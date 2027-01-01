//! Bluetooth transport abstraction, platform implementations and simulator.
//!
//! The HiTune Max5c (HP203) exposes its control protocol on Bluetooth Classic
//! RFCOMM channel 1 (Serial Port Profile), not on BLE GATT. All platform
//! specifics live in this crate; `device-manager` and the protocol crate only
//! see the [`ControlTransport`] trait and [`discover_platform_devices`].

use std::time::Duration;
use thiserror::Error;

pub mod mock;

#[cfg(windows)]
mod windows;
#[cfg(windows)]
pub use windows::{connect_platform, discover_audio, discover_platform_devices};

#[cfg(target_os = "macos")]
mod macos;
#[cfg(target_os = "macos")]
pub use macos::{connect_platform, discover_platform_devices};

#[cfg(not(any(windows, target_os = "macos")))]
pub fn connect_platform(
    _address: &str,
    _channel: u32,
) -> Result<Box<dyn ControlTransport>, TransportError> {
    Err(TransportError::UnsupportedPlatform)
}

#[cfg(not(any(windows, target_os = "macos")))]
pub fn discover_platform_devices(
    _cancel: &std::sync::atomic::AtomicBool,
) -> Result<Vec<shared_models::DiscoveredDevice>, TransportError> {
    Err(TransportError::UnsupportedPlatform)
}

#[derive(Debug, Error, Clone, PartialEq, Eq)]
pub enum TransportError {
    #[error("Bluetooth Classic RFCOMM is only implemented for Windows and macOS in this build")]
    UnsupportedPlatform,
    #[error("invalid Bluetooth address: {0}")]
    InvalidAddress(String),
    #[error("Bluetooth adapter unavailable: {0}")]
    AdapterUnavailable(String),
    #[error("Bluetooth permission denied: {0}")]
    PermissionDenied(String),
    #[error("control channel is busy: {0}")]
    Busy(String),
    #[error("connection timed out: {0}")]
    Timeout(String),
    #[error("could not connect to the headphones: {0}")]
    ConnectFailed(String),
    #[error("connection closed: {0}")]
    Disconnected(String),
    #[error("transport I/O error: {0}")]
    Io(String),
}

/// Blocking bidirectional byte-stream transport (one RFCOMM connection).
///
/// Implementations are used from a single worker thread at a time via the
/// device-manager lock, so no concurrent reads/writes occur.
pub trait ControlTransport: Send {
    /// Write a complete frame. Returns an error if the connection is lost.
    fn send(&mut self, data: &[u8]) -> Result<(), TransportError>;

    /// Wait up to `timeout` for incoming bytes. `Ok(None)` means the timeout
    /// elapsed without data; `Err(TransportError::Disconnected(_))` means the
    /// peer closed or reset the link.
    fn recv(&mut self, timeout: Duration) -> Result<Option<Vec<u8>>, TransportError>;
}

/// Convert a transport error into a user-facing error code/message.
impl TransportError {
    pub fn code(&self) -> &'static str {
        match self {
            TransportError::UnsupportedPlatform => "unsupported_platform",
            TransportError::InvalidAddress(_) => "invalid_address",
            TransportError::AdapterUnavailable(_) => "adapter_unavailable",
            TransportError::PermissionDenied(_) => "permission_denied",
            TransportError::Busy(_) => "channel_busy",
            TransportError::Timeout(_) => "connection_timeout",
            TransportError::ConnectFailed(_) => "connect_failed",
            TransportError::Disconnected(_) => "connection_lost",
            TransportError::Io(_) => "transport_io",
        }
    }
}
