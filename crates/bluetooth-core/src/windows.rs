//! Windows Bluetooth Classic transport (RFCOMM over Winsock `AF_BTH`) and
//! discovery via `bluetoothapis.dll`.
//!
//! Windows bonds the headphones during normal audio pairing. The RFCOMM
//! control socket is independent of the audio link: this module never touches
//! the audio endpoints.

use crate::{ControlTransport, TransportError};
use hp203_protocol::{is_hp203_name, parse_mac};
use shared_models::DiscoveredDevice;
use std::mem::size_of;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::OnceLock;
use std::time::Duration;
use windows_sys::Win32::Devices::Bluetooth::{
    BluetoothEnumerateInstalledServices, BluetoothFindDeviceClose, BluetoothFindFirstDevice,
    BluetoothFindFirstRadio, BluetoothFindNextDevice, BluetoothFindRadioClose,
    BLUETOOTH_DEVICE_INFO, BLUETOOTH_DEVICE_SEARCH_PARAMS, BLUETOOTH_FIND_RADIO_PARAMS, AF_BTH,
    BTHPROTO_RFCOMM,
};
use windows_sys::Win32::Foundation::{CloseHandle, HANDLE};
use windows_sys::Win32::Networking::WinSock::{
    closesocket, connect, getsockopt, ioctlsocket, recv, send, WSAGetLastError, WSAPoll,
    WSASocketW, WSADATA, WSAPOLLFD, FIONBIO, INVALID_SOCKET,
    POLLERR, POLLHUP, POLLRDNORM, POLLWRNORM, SOCKADDR, SOCKET, SOCK_STREAM, SO_ERROR,
    WSAEACCES, WSAECONNREFUSED, WSAECONNRESET, WSAEHOSTDOWN, WSAENETDOWN, WSAENETUNREACH,
    WSAENOTCONN, WSAETIMEDOUT, WSAEWOULDBLOCK, WSAStartup,
};
use windows_sys::core::GUID;

/// Winsock 2.2.
const WSA_VERSION: u16 = 0x0202;
/// Upper bound for a blocking `connect()` to the headphones' control channel.
const CONNECT_TIMEOUT: Duration = Duration::from_secs(12);
/// `SO_RCVTIMEO`/`SO_SNDTIMEO` style send guard.
const SEND_TIMEOUT_MS: u32 = 5000;
const RECV_CHUNK: usize = 4096;

fn ensure_wsa() -> Result<(), TransportError> {
    static INIT: OnceLock<Result<(), i32>> = OnceLock::new();
    match INIT.get_or_init(|| unsafe {
        let mut data: WSADATA = std::mem::zeroed();
        let rc = WSAStartup(WSA_VERSION, &mut data);
        if rc == 0 {
            Ok(())
        } else {
            Err(rc)
        }
    }) {
        Ok(()) => Ok(()),
        Err(rc) => Err(TransportError::Io(format!(
            "Winsock initialization failed (error {rc})"
        ))),
    }
}

fn last_error() -> i32 {
    unsafe { WSAGetLastError() }
}

fn map_connect_error(code: i32, address: &str) -> TransportError {
    match code {
        WSAETIMEDOUT => TransportError::Timeout(format!(
            "no response from {address} on the control channel"
        )),
        WSAECONNREFUSED => TransportError::ConnectFailed(format!(
            "{address} refused the control channel (10061). Connect the headphones as a \
             Bluetooth audio device first, and make sure no other app holds the control channel."
        )),
        WSAEHOSTDOWN | WSAENETDOWN | WSAENETUNREACH => TransportError::ConnectFailed(format!(
            "{address} is not reachable ({code}). Is the headset powered on and connected?"
        )),
        WSAEACCES => TransportError::PermissionDenied(format!(
            "Windows denied access to the Bluetooth control channel for {address} ({code})"
        )),
        other => TransportError::ConnectFailed(format!(
            "could not open RFCOMM channel to {address} (Windows error {other})"
        )),
    }
}

/// Blocking RFCOMM stream to one device.
pub struct WindowsTransport {
    socket: SOCKET,
}

impl WindowsTransport {
    fn open(socket: SOCKET) -> Self {
        Self { socket }
    }
}

impl Drop for WindowsTransport {
    fn drop(&mut self) {
        unsafe {
            closesocket(self.socket);
        }
    }
}

impl ControlTransport for WindowsTransport {
    fn send(&mut self, data: &[u8]) -> Result<(), TransportError> {
        let mut sent = 0usize;
        let deadline = std::time::Instant::now() + Duration::from_millis(SEND_TIMEOUT_MS as u64);
        while sent < data.len() {
            let remaining = &data[sent..];
            let n = unsafe { send(self.socket, remaining.as_ptr(), remaining.len() as i32, 0) };
            if n > 0 {
                sent += n as usize;
                continue;
            }
            let err = last_error();
            if err == WSAEWOULDBLOCK {
                if std::time::Instant::now() >= deadline {
                    return Err(TransportError::Timeout(
                        "timed out writing to the control channel".into(),
                    ));
                }
                wait_writable(self.socket, Duration::from_millis(50))?;
                continue;
            }
            return Err(map_io_error(err));
        }
        Ok(())
    }

    fn recv(&mut self, timeout: Duration) -> Result<Option<Vec<u8>>, TransportError> {
        let timeout_ms = timeout.as_millis().min(i32::MAX as u128) as i32;
        let mut poll = WSAPOLLFD {
            fd: self.socket,
            events: POLLRDNORM,
            revents: 0,
        };
        let ready = unsafe { WSAPoll(&mut poll, 1, timeout_ms) };
        if ready == 0 {
            return Ok(None);
        }
        if ready < 0 {
            let err = last_error();
            if err == WSAEWOULDBLOCK {
                return Ok(None);
            }
            return Err(map_io_error(err));
        }
        if poll.revents & (POLLERR | POLLHUP) != 0 && poll.revents & POLLRDNORM == 0 {
            return Err(TransportError::Disconnected(
                "the headphones closed the control channel".into(),
            ));
        }
        let mut buffer = vec![0u8; RECV_CHUNK];
        let n = unsafe { recv(self.socket, buffer.as_mut_ptr(), buffer.len() as i32, 0) };
        if n > 0 {
            buffer.truncate(n as usize);
            return Ok(Some(buffer));
        }
        if n == 0 {
            return Err(TransportError::Disconnected(
                "the headphones closed the control channel".into(),
            ));
        }
        let err = last_error();
        if err == WSAEWOULDBLOCK {
            return Ok(None);
        }
        Err(map_io_error(err))
    }
}

fn map_io_error(code: i32) -> TransportError {
    match code {
        WSAECONNRESET | WSAENOTCONN | WSAEHOSTDOWN => TransportError::Disconnected(format!(
            "the connection to the headphones was lost (error {code})"
        )),
        WSAETIMEDOUT => TransportError::Timeout("control channel timed out".into()),
        other => TransportError::Io(format!("Bluetooth socket error {other}")),
    }
}

fn wait_writable(socket: SOCKET, timeout: Duration) -> Result<(), TransportError> {
    let mut poll = WSAPOLLFD {
        fd: socket,
        events: POLLWRNORM,
        revents: 0,
    };
    let timeout_ms = timeout.as_millis().min(i32::MAX as u128) as i32;
    let ready = unsafe { WSAPoll(&mut poll, 1, timeout_ms) };
    if ready < 0 {
        return Err(map_io_error(last_error()));
    }
    Ok(())
}

/// Connect to the headphones' RFCOMM control channel.
///
/// Windows requires the headphones to be paired (bonded) with the PC. The
/// connection is opened non-blocking with a bounded timeout so an unreachable
/// headset cannot hang the caller.
pub fn connect_platform(
    address: &str,
    channel: u32,
) -> Result<Box<dyn ControlTransport>, TransportError> {
    ensure_wsa()?;
    let mac = parse_mac(address)
        .map_err(|err| TransportError::InvalidAddress(err.to_string()))?;
    // SOCKADDR_BTH.btAddr stores the address in display order: the first octet
    // of "AA:BB:CC:DD:EE:FF" is the most significant byte.
    let bt_addr: u64 = ((mac[0] as u64) << 40)
        | ((mac[1] as u64) << 32)
        | ((mac[2] as u64) << 24)
        | ((mac[3] as u64) << 16)
        | ((mac[4] as u64) << 8)
        | (mac[5] as u64);

    let socket = unsafe {
        WSASocketW(
            AF_BTH as i32,
            SOCK_STREAM,
            BTHPROTO_RFCOMM as i32,
            std::ptr::null(),
            0,
            WSA_FLAG_OVERLAPPED,
        )
    };
    if socket == INVALID_SOCKET {
        let err = last_error();
        return Err(if err == WSAENETDOWN || err == WSAEHOSTDOWN {
            TransportError::AdapterUnavailable(format!(
                "Bluetooth radio is unavailable (error {err})"
            ))
        } else {
            TransportError::Io(format!("could not create Bluetooth socket (error {err})"))
        });
    }

    // Non-blocking connect with an explicit timeout.
    let mut non_blocking: u32 = 1;
    if unsafe { ioctlsocket(socket, FIONBIO, &mut non_blocking) } != 0 {
        let err = last_error();
        unsafe { closesocket(socket) };
        return Err(TransportError::Io(format!("ioctlsocket failed ({err})")));
    }

    let mut sockaddr: windows_sys::Win32::Devices::Bluetooth::SOCKADDR_BTH = unsafe {
        std::mem::zeroed()
    };
    sockaddr.addressFamily = AF_BTH;
    sockaddr.btAddr = bt_addr;
    sockaddr.port = channel;

    let rc = unsafe {
        connect(
            socket,
            &sockaddr as *const _ as *const SOCKADDR,
            size_of::<windows_sys::Win32::Devices::Bluetooth::SOCKADDR_BTH>() as i32,
        )
    };

    if rc != 0 {
        let err = last_error();
        if err != WSAEWOULDBLOCK {
            unsafe { closesocket(socket) };
            return Err(map_connect_error(err, address));
        }
        let mut poll = WSAPOLLFD {
            fd: socket,
            events: POLLWRNORM,
            revents: 0,
        };
        let ready = unsafe { WSAPoll(&mut poll, 1, CONNECT_TIMEOUT.as_millis() as i32) };
        if ready == 0 {
            unsafe { closesocket(socket) };
            return Err(TransportError::Timeout(format!(
                "timed out connecting to {address} on RFCOMM channel {channel}"
            )));
        }
        if ready < 0 {
            let err = last_error();
            unsafe { closesocket(socket) };
            return Err(map_connect_error(err, address));
        }
        let mut so_error: i32 = 0;
        let mut len = size_of::<i32>() as i32;
        if unsafe {
            getsockopt(
                socket,
                SOL_SOCKET,
                SO_ERROR,
                &mut so_error as *mut i32 as *mut u8,
                &mut len,
            )
        } != 0
        {
            let err = last_error();
            unsafe { closesocket(socket) };
            return Err(map_connect_error(err, address));
        }
        if so_error != 0 {
            unsafe { closesocket(socket) };
            return Err(map_connect_error(so_error, address));
        }
    }

    // Back to blocking mode for writes; reads always poll first.
    non_blocking = 0;
    if unsafe { ioctlsocket(socket, FIONBIO, &mut non_blocking) } != 0 {
        let err = last_error();
        unsafe { closesocket(socket) };
        return Err(TransportError::Io(format!("ioctlsocket restore failed ({err})")));
    }

    Ok(Box::new(WindowsTransport::open(socket)))
}

const WSA_FLAG_OVERLAPPED: u32 = 0x01;
const SOL_SOCKET: i32 = 0xFFFF;

/// Serial Port Profile service UUID.
const SPP_GUID: GUID = GUID::from_u128(0x00001101_0000_1000_8000_00805f9b34fb);

/// `windows-sys`' `GUID` does not implement `PartialEq`, compare fields.
fn guid_eq(a: &GUID, b: &GUID) -> bool {
    a.data1 == b.data1 && a.data2 == b.data2 && a.data3 == b.data3 && a.data4 == b.data4
}

fn wide_to_string(wide: &[u16]) -> String {
    let len = wide.iter().position(|&c| c == 0).unwrap_or(wide.len());
    String::from_utf16_lossy(&wide[..len])
}

/// Enumerate nearby/paired Bluetooth Classic devices and return only those
/// matching the HiTune Max5c / HP203 naming evidence.
///
/// `paired` reflects Windows' remembered/authenticated state. RSSI is not
/// exposed by the `bluetoothapis` enumeration APIs, so it is `None` rather
/// than invented.
pub fn discover_platform_devices(
    cancel: &AtomicBool,
) -> Result<Vec<DiscoveredDevice>, TransportError> {
    Ok(enumerate_audio(cancel, false)?.into_iter().map(|(d, _)| d).collect())
}

pub fn discover_audio() -> Result<Vec<(DiscoveredDevice, bool)>, TransportError> {
    enumerate_audio(&AtomicBool::new(false), true)
}

fn enumerate_audio(cancel: &AtomicBool, all: bool) -> Result<Vec<(DiscoveredDevice, bool)>, TransportError> {
    unsafe {
        let radio_params = BLUETOOTH_FIND_RADIO_PARAMS {
            dwSize: size_of::<BLUETOOTH_FIND_RADIO_PARAMS>() as u32,
        };
        let mut radio: HANDLE = std::ptr::null_mut();
        let radio_find = BluetoothFindFirstRadio(&radio_params, &mut radio);
        if radio_find.is_null() {
            return Err(TransportError::AdapterUnavailable(
                "no Bluetooth radio was found (is Bluetooth enabled on this PC?)".into(),
            ));
        }

        let mut found: Vec<(DiscoveredDevice, bool)> = Vec::new();
        let search = BLUETOOTH_DEVICE_SEARCH_PARAMS {
            dwSize: size_of::<BLUETOOTH_DEVICE_SEARCH_PARAMS>() as u32,
            fReturnAuthenticated: 1,
            fReturnRemembered: 1,
            fReturnUnknown: i32::from(all),
            fReturnConnected: 1,
            fIssueInquiry: 1,
            cTimeoutMultiplier: 3,
            hRadio: radio,
        };
        let mut info: BLUETOOTH_DEVICE_INFO = std::mem::zeroed();
        info.dwSize = size_of::<BLUETOOTH_DEVICE_INFO>() as u32;

        let device_find = BluetoothFindFirstDevice(&search, &mut info);
        if !device_find.is_null() {
            loop {
                if cancel.load(Ordering::Relaxed) {
                    break;
                }
                let name = wide_to_string(&info.szName);
                // Bluetooth Class of Device: major class Audio/Video.
                let audio = info.ulClassofDevice & 0x1f00 == 0x0400;
                if is_hp203_name(&name) || (all && (audio || name.to_lowercase().contains("hitune"))) {
                    let raw = info.Address.Anonymous.ullLong;
                    let address = format!(
                        "{:02X}:{:02X}:{:02X}:{:02X}:{:02X}:{:02X}",
                        (raw >> 40) & 0xFF,
                        (raw >> 32) & 0xFF,
                        (raw >> 24) & 0xFF,
                        (raw >> 16) & 0xFF,
                        (raw >> 8) & 0xFF,
                        raw & 0xFF
                    );
                    let mut services = [GUID::from_u128(0); 16];
                    let mut service_count = services.len() as u32;
                    let rc = if all { 1 } else { BluetoothEnumerateInstalledServices(
                        radio,
                        &info,
                        &mut service_count,
                        services.as_mut_ptr(),
                    ) };
                    let supports_spp = rc == 0
                        && services[..(service_count as usize).min(services.len())]
                            .iter()
                            .any(|g| guid_eq(g, &SPP_GUID));
                    if all || supports_spp || info.fRemembered != 0 || info.fConnected != 0 {
                        let entry = DiscoveredDevice {
                            address: address.clone(),
                            name: name.clone(),
                            rssi: None,
                            paired: info.fRemembered != 0 || info.fAuthenticated != 0,
                            mock: false,
                        };
                        if !found.iter().any(|(d, _)| d.address == entry.address) {
                            found.push((entry, info.fConnected != 0));
                        }
                    }
                }
                if BluetoothFindNextDevice(device_find, &mut info) == 0 {
                    break;
                }
            }
            BluetoothFindDeviceClose(device_find);
        }

        BluetoothFindRadioClose(radio_find);
        if !radio.is_null() {
            CloseHandle(radio);
        }
        Ok(found)
    }
}
