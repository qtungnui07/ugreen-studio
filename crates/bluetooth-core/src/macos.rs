//! macOS Bluetooth Classic transport (IOBluetooth RFCOMM) and discovery.
//!
//! STATUS: implementation available — **not compiled or hardware-verified on
//! macOS** in the environment where this project was built (Windows 11).
//! The protocol framing and RFCOMM channel (1) are the same as on Windows; the
//! only platform-specific part is this file. See `docs/macos-setup.md`.
//!
//! IOBluetooth delivers RFCOMM data through the run loop to a delegate, so the
//! delegate stores incoming bytes in a process-wide buffer that
//! [`ControlTransport::recv`] drains. Only one control connection is open at a
//! time (enforced by `device-manager`).

use crate::{ControlTransport, TransportError};
use hp203_protocol::{is_hp203_name, parse_mac};
use objc2::rc::Retained;
use objc2::runtime::{AnyObject, ProtocolObject};
use objc2::{define_class, msg_send, AllocAnyThread};
use objc2_foundation::{NSArray, NSObject, NSObjectProtocol};
use objc2_io_bluetooth::{
    BluetoothRFCOMMChannelID, IOBluetoothDevice, IOBluetoothRFCOMMChannel,
    IOBluetoothRFCOMMChannelDelegate, IOReturn,
};
use shared_models::DiscoveredDevice;
use std::collections::VecDeque;
use std::ffi::c_void;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Condvar, Mutex, OnceLock};
use std::time::{Duration, Instant};

struct Inbox {
    bytes: VecDeque<u8>,
    closed: bool,
}

fn inbox() -> &'static (Mutex<Inbox>, Condvar) {
    static INBOX: OnceLock<(Mutex<Inbox>, Condvar)> = OnceLock::new();
    INBOX.get_or_init(|| {
        (
            Mutex::new(Inbox {
                bytes: VecDeque::new(),
                closed: false,
            }),
            Condvar::new(),
        )
    })
}

define_class!(
    #[unsafe(super(NSObject))]
    #[name = "UGREENStudioRFCOMMDelegate"]
    #[derive(Debug)]
    struct RfcommDelegate;

    impl RfcommDelegate {
        #[unsafe(method(rfcommChannelData:data:length:))]
        fn rfcomm_channel_data(
            &self,
            _channel: Option<&IOBluetoothRFCOMMChannel>,
            data: *mut c_void,
            length: usize,
        ) {
            if data.is_null() || length == 0 {
                return;
            }
            // SAFETY: IOBluetooth passes a valid buffer of `length` bytes.
            let slice = unsafe { std::slice::from_raw_parts(data as *const u8, length) };
            let (lock, cvar) = inbox();
            if let Ok(mut guard) = lock.lock() {
                guard.bytes.extend(slice.iter().copied());
                cvar.notify_all();
            }
        }

        #[unsafe(method(rfcommChannelClosed:))]
        fn rfcomm_channel_closed(&self, _channel: Option<&IOBluetoothRFCOMMChannel>) {
            let (lock, cvar) = inbox();
            if let Ok(mut guard) = lock.lock() {
                guard.closed = true;
                cvar.notify_all();
            }
        }
    }

    unsafe impl NSObjectProtocol for RfcommDelegate {}
    unsafe impl IOBluetoothRFCOMMChannelDelegate for RfcommDelegate {}
);

impl RfcommDelegate {
    fn new() -> Retained<Self> {
        unsafe { msg_send![Self::alloc(), init] }
    }
}

pub struct MacTransport {
    channel: Retained<IOBluetoothRFCOMMChannel>,
    /// Keeps the delegate alive for the lifetime of the channel.
    _delegate: Retained<RfcommDelegate>,
}

unsafe impl Send for MacTransport {}

impl MacTransport {
    fn open(channel: Retained<IOBluetoothRFCOMMChannel>, delegate: Retained<RfcommDelegate>) -> Self {
        Self {
            channel,
            _delegate: delegate,
        }
    }
}

impl Drop for MacTransport {
    fn drop(&mut self) {
        unsafe { self.channel.closeChannel() };
    }
}

impl ControlTransport for MacTransport {
    fn send(&mut self, data: &[u8]) -> Result<(), TransportError> {
        if data.is_empty() {
            return Ok(());
        }
        // writeSync blocks until the bytes are handed to the controller.
        let mut copy = data.to_vec();
        let rc: IOReturn = unsafe {
            self.channel
                .writeSync_length(copy.as_mut_ptr() as *mut c_void, data.len() as u16)
        };
        if rc != 0 {
            return Err(TransportError::Disconnected(format!(
                "IOBluetooth write failed (IOReturn 0x{rc:08X})"
            )));
        }
        Ok(())
    }

    fn recv(&mut self, timeout: Duration) -> Result<Option<Vec<u8>>, TransportError> {
        let (lock, cvar) = inbox();
        let deadline = Instant::now() + timeout;
        let mut guard = lock
            .lock()
            .map_err(|_| TransportError::Io("receive buffer poisoned".into()))?;
        loop {
            if !guard.bytes.is_empty() {
                let chunk: Vec<u8> = guard.bytes.drain(..).collect();
                return Ok(Some(chunk));
            }
            if guard.closed {
                return Err(TransportError::Disconnected(
                    "the headphones closed the control channel".into(),
                ));
            }
            let now = Instant::now();
            if now >= deadline {
                return Ok(None);
            }
            let (next, _) = cvar
                .wait_timeout(guard, deadline - now)
                .map_err(|_| TransportError::Io("receive buffer poisoned".into()))?;
            guard = next;
        }
    }
}

fn find_paired_device(address: &str) -> Result<Retained<IOBluetoothDevice>, TransportError> {
    let wanted = address.to_uppercase();
    let paired: Option<Retained<NSArray<IOBluetoothDevice>>> = unsafe { IOBluetoothDevice::pairedDevices() };
    let Some(paired) = paired else {
        return Err(TransportError::ConnectFailed(
            "macOS returned no paired Bluetooth devices".into(),
        ));
    };
    for device in paired.iter() {
        let Some(addr) = device.addressString() else {
            continue;
        };
        if addr.to_string().eq_ignore_ascii_case(&wanted) {
            return Ok(device);
        }
    }
    Err(TransportError::ConnectFailed(format!(
        "{address} is not paired with this Mac. Pair the headphones in System Settings first."
    )))
}

pub fn connect_platform(
    address: &str,
    channel: u32,
) -> Result<Box<dyn ControlTransport>, TransportError> {
    parse_mac(address).map_err(|err| TransportError::InvalidAddress(err.to_string()))?;
    {
        let (lock, _) = inbox();
        if let Ok(mut guard) = lock.lock() {
            guard.bytes.clear();
            guard.closed = false;
        }
    }
    let device = find_paired_device(address)?;
    let delegate = RfcommDelegate::new();
    let mut channel_ref: Option<Retained<IOBluetoothRFCOMMChannel>> = None;
    let delegate_obj: &AnyObject = &delegate;
    let rc: IOReturn = unsafe {
        device.openRFCOMMChannelSync_withChannelID_delegate(
            Some(&mut channel_ref),
            channel as BluetoothRFCOMMChannelID,
            Some(ProtocolObject::from_ref(delegate_obj)),
        )
    };
    if rc != 0 {
        return Err(match rc {
            0xE00002C1 => TransportError::PermissionDenied(
                "Bluetooth permission was denied. Allow UGREEN Studio in System Settings › \
                 Privacy & Security › Bluetooth."
                    .into(),
            ),
            _ => TransportError::ConnectFailed(format!(
                "IOBluetooth could not open RFCOMM channel {channel} (IOReturn 0x{rc:08X}). \
                 Make sure the headphones are connected and powered on."
            )),
        });
    }
    let Some(channel_ref) = channel_ref else {
        return Err(TransportError::ConnectFailed(
            "IOBluetooth returned no RFCOMM channel".into(),
        ));
    };
    Ok(Box::new(MacTransport::open(channel_ref, delegate)))
}

pub fn discover_platform_devices(
    cancel: &AtomicBool,
) -> Result<Vec<DiscoveredDevice>, TransportError> {
    let paired: Option<Retained<NSArray<IOBluetoothDevice>>> = unsafe { IOBluetoothDevice::pairedDevices() };
    let Some(paired) = paired else {
        return Err(TransportError::AdapterUnavailable(
            "Bluetooth is unavailable. Enable Bluetooth and grant UGREEN Studio permission in \
             System Settings › Privacy & Security › Bluetooth."
                .into(),
        ));
    };
    let mut found = Vec::new();
    for device in paired.iter() {
        if cancel.load(Ordering::Relaxed) {
            break;
        }
        let name = device.name().map(|n| n.to_string()).unwrap_or_default();
        let Some(addr) = device.addressString() else {
            continue;
        };
        let address = addr.to_string().to_uppercase();
        if !is_hp203_name(&name) || found.iter().any(|d: &DiscoveredDevice| d.address == address) {
            continue;
        }
        found.push(DiscoveredDevice {
            address,
            name,
            rssi: None,
            paired: true,
            mock: false,
        });
    }
    Ok(found)
}

