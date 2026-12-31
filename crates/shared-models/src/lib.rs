//! Serializable models shared between the Rust backend and the React frontend.
//!
//! Every field is serialized as `camelCase` so the TypeScript types in
//! `apps/desktop/src/lib/types.ts` mirror these structs one-to-one.

use serde::{Deserialize, Serialize};

/// Address used to reach the built-in protocol simulator.
pub const MOCK_ADDRESS: &str = "MOCK:HP203:DEMO";

/// Noise control modes exposed by the HP203 UI.
///
/// The wire value is composed as `(depth << 4) | mode`, see
/// [`crate`]/hp203-protocol for the evidence. `Unknown` is only produced when
/// the headphones report a byte that is not in the verified table.
#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq, Hash)]
#[serde(rename_all = "camelCase")]
pub enum AncMode {
    Off,
    Transparency,
    Adaptive,
    Deep,
    Medium,
    Light,
    Unknown,
}

impl AncMode {
    /// The six user-selectable modes, in the order shown in the UI.
    pub const SELECTABLE: [AncMode; 6] = [
        AncMode::Off,
        AncMode::Transparency,
        AncMode::Adaptive,
        AncMode::Deep,
        AncMode::Medium,
        AncMode::Light,
    ];

    pub fn label(self) -> &'static str {
        match self {
            AncMode::Off => "Off",
            AncMode::Transparency => "Transparency",
            AncMode::Adaptive => "Adaptive ANC",
            AncMode::Deep => "Deep ANC",
            AncMode::Medium => "Medium ANC",
            AncMode::Light => "Light ANC",
            AncMode::Unknown => "Unrecognized mode",
        }
    }
}

/// Equalizer presets. Custom EQ is not part of the verified HP203 protocol.
#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq, Hash)]
#[serde(rename_all = "camelCase")]
pub enum EqPreset {
    Classic,
    Pop,
    Bass,
    Jazz,
    Electronic,
    Rock,
    Treble,
    Classical,
    Unknown,
}

impl EqPreset {
    /// The eight verified preset cards, in the order requested by the product spec.
    pub const ALL: [EqPreset; 8] = [
        EqPreset::Classic,
        EqPreset::Pop,
        EqPreset::Bass,
        EqPreset::Jazz,
        EqPreset::Electronic,
        EqPreset::Rock,
        EqPreset::Treble,
        EqPreset::Classical,
    ];

    pub fn label(self) -> &'static str {
        match self {
            EqPreset::Classic => "Classic",
            EqPreset::Pop => "Pop",
            EqPreset::Bass => "Bass",
            EqPreset::Jazz => "Jazz",
            EqPreset::Electronic => "Electronic",
            EqPreset::Rock => "Rock",
            EqPreset::Treble => "Treble",
            EqPreset::Classical => "Classical",
            EqPreset::Unknown => "Unrecognized preset",
        }
    }
}

/// A Bluetooth Classic device returned by discovery.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct DiscoveredDevice {
    /// Bluetooth address in `AA:BB:CC:DD:EE:FF` form, or [`MOCK_ADDRESS`].
    pub address: String,
    pub name: String,
    /// RSSI is only available from inquiry results; paired/remembered devices have none.
    pub rssi: Option<i16>,
    /// True when Windows/macOS reports the device as paired (remembered).
    pub paired: bool,
    /// True for the built-in protocol simulator.
    pub mock: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct BatteryInfo {
    pub level: Option<u8>,
    /// `None` when the protocol/firmware does not report a charging flag.
    pub charging: Option<bool>,
    /// False when charging state is not exposed by the captured HP203 status layout.
    pub charging_supported: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct DeviceInfo {
    pub model: String,
    pub hardware_id: String,
    pub address: String,
    /// Candidate firmware version parsed from the version response. Field layout is unconfirmed.
    pub firmware_version: Option<String>,
    pub firmware_raw: Vec<u8>,
    pub protocol_version: String,
    pub transport: String,
    pub mock: bool,
    pub connected_since_ms: Option<u64>,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct AudioSettings {
    pub game_mode: bool,
    pub spatial_audio: bool,
    /// The headphones' Hi-Res / high-quality-decoding flag (related to LDAC).
    pub high_quality_enabled: bool,
    pub dual_link_enabled: bool,
}

/// State decoded from the 22-byte status response (command `0x04`).
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct DeviceState {
    pub battery: BatteryInfo,
    pub anc_mode: AncMode,
    /// Raw ANC byte from status offset 3, kept for diagnostics.
    pub anc_raw: u8,
    pub eq_preset: EqPreset,
    /// Raw EQ code from status offset 4, kept for diagnostics.
    pub eq_raw: u8,
    pub audio: AudioSettings,
    pub raw_status: Vec<u8>,
    pub voice_prompt: String,
    pub prompt_volume: u8,
    pub button_single: Option<String>,
    pub button_hold: Option<String>,
}

#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub enum ConnectionPhase {
    Disconnected,
    Connecting,
    Connected,
    Reconnecting,
    Error,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct ConnectionStatus {
    pub phase: ConnectionPhase,
    pub address: Option<String>,
    pub name: Option<String>,
    pub mock: bool,
    pub last_error: Option<String>,
    pub reconnect_attempt: u32,
    pub auto_reconnect: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct DualLinkDevice {
    pub index: u8,
    pub name: String,
    pub address: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct DualLinkState {
    pub enabled: bool,
    pub devices: Vec<DualLinkDevice>,
}

#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub enum FeatureStatus {
    Verified,
    PartiallyVerified,
    Unknown,
    Unsupported,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct FeatureSupport {
    pub id: String,
    pub name: String,
    pub status: FeatureStatus,
    pub detail: String,
    pub control_exposed: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct DiagnosticEvent {
    /// Milliseconds since the Unix epoch.
    pub timestamp_ms: u64,
    /// `info`, `warn` or `error`.
    pub level: String,
    pub message: String,
}

/// Complete state sent to the frontend on every change.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct DeviceSnapshot {
    pub connection: ConnectionStatus,
    pub device: Option<DeviceInfo>,
    pub state: Option<DeviceState>,
    pub dual_link: Option<DualLinkState>,
    pub features: Vec<FeatureSupport>,
    pub diagnostics: Vec<DiagnosticEvent>,
}

/// A serializable error returned by Tauri commands.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct AppError {
    pub code: String,
    pub message: String,
}

impl AppError {
    pub fn new(code: impl Into<String>, message: impl Into<String>) -> Self {
        Self {
            code: code.into(),
            message: message.into(),
        }
    }

    pub fn not_connected() -> Self {
        Self::new(
            "not_connected",
            "No headphones are connected. Connect a HiTune Max5c first.",
        )
    }
}

impl std::fmt::Display for AppError {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        write!(f, "{}: {}", self.code, self.message)
    }
}

impl std::error::Error for AppError {}

/// Static metadata used by the About view.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct AppInfo {
    pub app_version: String,
    pub protocol_version: String,
    pub target_device: String,
    pub hardware_id: String,
    /// `None` for local builds that have no published repository configured.
    pub repository_url: Option<String>,
    pub license: String,
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn mock_address_is_stable() {
        assert_eq!(MOCK_ADDRESS, "MOCK:HP203:DEMO");
    }

    #[test]
    fn anc_modes_are_serialized_as_camel_case_strings() {
        let text = serde_json::to_string(&AncMode::Transparency).unwrap();
        assert_eq!(text, "\"transparency\"");
        let text = serde_json::to_string(&EqPreset::Electronic).unwrap();
        assert_eq!(text, "\"electronic\"");
        let text = serde_json::to_string(&FeatureStatus::PartiallyVerified).unwrap();
        assert_eq!(text, "\"partiallyVerified\"");
    }

    #[test]
    fn snapshot_round_trips() {
        let snapshot = DeviceSnapshot {
            connection: ConnectionStatus {
                phase: ConnectionPhase::Disconnected,
                address: None,
                name: None,
                mock: false,
                last_error: None,
                reconnect_attempt: 0,
                auto_reconnect: true,
            },
            device: None,
            state: None,
            dual_link: None,
            features: vec![FeatureSupport {
                id: "battery".into(),
                name: "Battery".into(),
                status: FeatureStatus::Verified,
                detail: "test".into(),
                control_exposed: false,
            }],
            diagnostics: vec![DiagnosticEvent {
                timestamp_ms: 1,
                level: "info".into(),
                message: "hello".into(),
            }],
        };
        let json = serde_json::to_string(&snapshot).unwrap();
        assert!(json.contains("\"autoReconnect\":true"));
        assert!(json.contains("\"controlExposed\":false"));
        let back: DeviceSnapshot = serde_json::from_str(&json).unwrap();
        assert_eq!(back, snapshot);
    }
}
