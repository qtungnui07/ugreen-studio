//! Clean-room UG1 protocol implementation for the UGREEN HiTune Max5c (HP203).
//!
//! # Transport
//!
//! Control runs over Bluetooth Classic RFCOMM channel 1 (SPP service UUID
//! `00001101-0000-1000-8000-00805F9B34FB`). It is **not** a BLE GATT protocol.
//! This crate contains no Bluetooth or platform code so it can be unit-tested
//! everywhere.
//!
//! # Frame formats (evidence in `docs/protocol-research.md`)
//!
//! Request  (host -> headphones):
//! `AA BB CC | cmd | len | payload[len] | crc16_modbus(cmd..payload) LE`
//!
//! Response (headphones -> host):
//! `DD EE FF | cmd | status | len | payload[len] | crc16_ccitt_false(cmd..payload) LE`
//!
//! Notification (headphones -> host, push):
//! `85 86 87 | kind | cmd | data[table[cmd]]` (no checksum observed; layout
//! taken from Gadgetbridge source evidence and not yet verified on hardware).
//!
//! Command `0x0D` (connected-device list) is special: its captured response
//! frames carry a 2-byte trailer that does not validate as any common CRC-16
//! over any contiguous slice, so it is treated as opaque. The other captured
//! responses (`0x01`, `0x04`) validate as CRC-16/CCITT-FALSE.

use shared_models::{
    AncMode, AudioSettings, BatteryInfo, DeviceState, DualLinkDevice, EqPreset,
};
use thiserror::Error;

pub const PROTOCOL_VERSION: &str = env!("CARGO_PKG_VERSION");

/// Header of a host -> headphones command frame.
pub const REQUEST_HEADER: [u8; 3] = [0xAA, 0xBB, 0xCC];
/// Header of a headphones -> host response frame.
pub const RESPONSE_HEADER: [u8; 3] = [0xDD, 0xEE, 0xFF];
/// Header of a headphones -> host push/notification frame.
pub const NOTIFICATION_HEADER: [u8; 3] = [0x85, 0x86, 0x87];

/// Bluetooth Classic RFCOMM channel used by the UG1 control protocol.
pub const RFCOMM_CHANNEL: u32 = 1;
/// Bluetooth Classic Serial Port Profile service UUID.
pub const SPP_SERVICE_UUID: &str = "00001101-0000-1000-8000-00805F9B34FB";

// Command identifiers. Only commands actually used by this application are
// listed in the protocol constants; see docs/protocol-commands.md for the
// remaining captured/candidate identifiers.
pub const CMD_VERSION: u8 = 0x01;
pub const CMD_STATUS: u8 = 0x04;
pub const CMD_EQ: u8 = 0x05;
pub const CMD_DUAL_LINK: u8 = 0x06;
pub const CMD_GAME_MODE: u8 = 0x08;
pub const CMD_ANC: u8 = 0x09;
pub const CMD_HIGH_QUALITY: u8 = 0x0B;
pub const CMD_PROMPT_LANGUAGE: u8 = 0x0C;
pub const CMD_DEVICES: u8 = 0x0D;
pub const CMD_PROMPT_VOLUME: u8 = 0x11;
pub const CMD_SPATIAL_AUDIO: u8 = 0x12;

// Status response layout (22-byte HP203 response).
pub const ST_BATTERY: usize = 0;
pub const ST_ANC: usize = 3;
pub const ST_EQ: usize = 4;
pub const ST_DUAL_LINK: usize = 5;
pub const ST_GAME: usize = 6;
pub const ST_HIGH_QUALITY: usize = 7;
pub const ST_BUTTONS: usize = 8;
pub const ST_VOICE: usize = 16;
pub const ST_PROMPT_VOLUME: usize = 19;
pub const ST_SPATIAL: usize = 20;
/// Shortest status response this crate can decode (offsets 0..=20).
pub const STATUS_MIN_LEN: usize = 21;

#[derive(Debug, Error, Clone, PartialEq, Eq)]
pub enum ProtocolError {
    #[error("command payload is {0} bytes; the length field is limited to 255 bytes")]
    PayloadTooLong(usize),
    #[error("{0}")]
    InvalidPayload(String),
    #[error("command 0x{0:02X} is not supported by the HP203 implementation")]
    UnknownCommand(u8),
    #[error("mode cannot be encoded by the verified HP203 protocol")]
    UnsupportedMode,
    #[error("the headphones rejected command 0x{0:02X}")]
    CommandRejected(u8),
    #[error("checksum mismatch: expected 0x{expected:04X}, got 0x{actual:04X}")]
    BadChecksum { expected: u16, actual: u16 },
}

/// Checksum used by host -> headphones request frames: CRC-16/MODBUS
/// (polynomial 0xA001 reflected, initial value 0xFFFF, no final XOR).
pub fn crc16_modbus(data: &[u8]) -> u16 {
    let mut crc: u16 = 0xFFFF;
    for &byte in data {
        crc ^= u16::from(byte);
        for _ in 0..8 {
            if crc & 1 != 0 {
                crc = (crc >> 1) ^ 0xA001;
            } else {
                crc >>= 1;
            }
        }
    }
    crc
}

/// Checksum used by headphones -> host response frames: CRC-16/CCITT-FALSE
/// (polynomial 0x1021, initial value 0xFFFF, non-reflected, no final XOR).
/// Verified against live responses to commands 0x01 and 0x04.
pub fn crc16_ccitt_false(data: &[u8]) -> u16 {
    let mut crc: u16 = 0xFFFF;
    for &byte in data {
        crc ^= u16::from(byte) << 8;
        for _ in 0..8 {
            if crc & 0x8000 != 0 {
                crc = (crc << 1) ^ 0x1021;
            } else {
                crc <<= 1;
            }
        }
    }
    crc
}

/// Encode a request for an arbitrary command id.
pub fn encode_command(cmd: u8, payload: &[u8]) -> Result<Vec<u8>, ProtocolError> {
    if payload.len() > u8::MAX as usize {
        return Err(ProtocolError::PayloadTooLong(payload.len()));
    }
    Ok(encode_small(cmd, payload))
}

/// Infallible encoder for the small payloads used by this crate (len <= 255).
fn encode_small(cmd: u8, payload: &[u8]) -> Vec<u8> {
    debug_assert!(payload.len() <= u8::MAX as usize);
    let mut frame = Vec::with_capacity(3 + 2 + payload.len() + 2);
    frame.extend_from_slice(&REQUEST_HEADER);
    frame.push(cmd);
    frame.push(payload.len() as u8);
    frame.extend_from_slice(payload);
    let crc = crc16_modbus(&frame[3..]);
    frame.extend_from_slice(&crc.to_le_bytes());
    frame
}

/// Request the 22-byte device status (`0x04`).
pub fn get_status() -> Vec<u8> {
    encode_small(CMD_STATUS, &[0x00])
}

/// Request firmware/version information (`0x01`).
pub fn get_version() -> Vec<u8> {
    encode_small(CMD_VERSION, &[0x00])
}

/// Request the connected-device list (`0x0D`, multi-frame response).
pub fn get_devices() -> Vec<u8> {
    encode_small(CMD_DEVICES, &[0x00])
}

/// Encode the wire byte for a selectable ANC mode.
///
/// Byte layout established from the Gadgetbridge patch and the independent
/// Python client: high nibble selects depth (A deep, B medium, C light,
/// D adaptive), low nibble selects the function (0 off, 1 ANC, 2 transparency).
pub fn anc_wire_value(mode: AncMode) -> Option<u8> {
    match mode {
        AncMode::Off => Some(0xD0),
        AncMode::Transparency => Some(0xD2),
        AncMode::Adaptive => Some(0xD1),
        AncMode::Deep => Some(0xA1),
        AncMode::Medium => Some(0xB1),
        AncMode::Light => Some(0xC1),
        AncMode::Unknown => None,
    }
}

/// Decode an ANC status byte. Unrecognized values become [`AncMode::Unknown`]
/// so the caller can still display battery and EQ state.
pub fn anc_mode_from_wire(raw: u8) -> AncMode {
    let depth = raw >> 4;
    let function = raw & 0x0F;
    match function {
        0x01 => match depth {
            0xA => AncMode::Deep,
            0xB => AncMode::Medium,
            0xC => AncMode::Light,
            0xD => AncMode::Adaptive,
            _ => AncMode::Unknown,
        },
        0x00 => {
            if raw == 0x00 || matches!(depth, 0xA..=0xD) {
                AncMode::Off
            } else {
                AncMode::Unknown
            }
        }
        0x02 => {
            if raw == 0x02 || matches!(depth, 0xA..=0xD) {
                AncMode::Transparency
            } else {
                AncMode::Unknown
            }
        }
        _ => AncMode::Unknown,
    }
}

/// Encode the EQ preset code (`0x05`).
pub fn eq_wire_value(preset: EqPreset) -> Option<u8> {
    match preset {
        EqPreset::Classic => Some(0x00),
        EqPreset::Jazz => Some(0x01),
        EqPreset::Electronic => Some(0x02),
        EqPreset::Pop => Some(0x03),
        EqPreset::Classical => Some(0x04),
        EqPreset::Rock => Some(0x05),
        EqPreset::Bass => Some(0x06),
        EqPreset::Treble => Some(0x07),
        EqPreset::Unknown => None,
    }
}

/// Decode an EQ preset code.
pub fn eq_preset_from_code(code: u8) -> EqPreset {
    match code {
        0x00 => EqPreset::Classic,
        0x01 => EqPreset::Jazz,
        0x02 => EqPreset::Electronic,
        0x03 => EqPreset::Pop,
        0x04 => EqPreset::Classical,
        0x05 => EqPreset::Rock,
        0x06 => EqPreset::Bass,
        0x07 => EqPreset::Treble,
        _ => EqPreset::Unknown,
    }
}

pub fn set_anc(mode: AncMode) -> Result<Vec<u8>, ProtocolError> {
    let wire = anc_wire_value(mode).ok_or(ProtocolError::UnsupportedMode)?;
    Ok(encode_small(CMD_ANC, &[wire]))
}

pub fn set_eq(preset: EqPreset) -> Result<Vec<u8>, ProtocolError> {
    let code = eq_wire_value(preset).ok_or(ProtocolError::UnsupportedMode)?;
    Ok(encode_small(CMD_EQ, &[code]))
}

pub fn set_game_mode(enabled: bool) -> Vec<u8> {
    encode_small(CMD_GAME_MODE, &[u8::from(enabled)])
}

pub fn set_spatial_audio(enabled: bool) -> Vec<u8> {
    encode_small(CMD_SPATIAL_AUDIO, &[u8::from(enabled)])
}

/// A decoded request frame (host -> headphones). Used by the simulator and tests.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct RequestFrame {
    pub command: u8,
    pub payload: Vec<u8>,
    pub raw: Vec<u8>,
}

/// Decode and validate one complete request frame using CRC-16/MODBUS.
pub fn decode_request(frame: &[u8]) -> Result<RequestFrame, ProtocolError> {
    if frame.len() < 7 {
        return Err(ProtocolError::InvalidPayload("request frame is too short".into()));
    }
    if frame[..3] != REQUEST_HEADER {
        return Err(ProtocolError::InvalidPayload("request frame has an invalid header".into()));
    }
    let command = frame[3];
    let payload_len = frame[4] as usize;
    let total = 7 + payload_len;
    if frame.len() < total {
        return Err(ProtocolError::InvalidPayload(format!(
            "request frame is {} bytes, expected {total}",
            frame.len()
        )));
    }
    let actual = u16::from_le_bytes([frame[total - 2], frame[total - 1]]);
    let expected = crc16_modbus(&frame[3..5 + payload_len]);
    if actual != expected {
        return Err(ProtocolError::BadChecksum { expected, actual });
    }
    Ok(RequestFrame {
        command,
        payload: frame[5..5 + payload_len].to_vec(),
        raw: frame[..total].to_vec(),
    })
}

/// Encode a response frame using CRC-16/CCITT-FALSE (little-endian).
/// Used by the built-in protocol simulator and tests.
pub fn encode_response(cmd: u8, status: u8, payload: &[u8]) -> Result<Vec<u8>, ProtocolError> {
    if payload.len() > u8::MAX as usize {
        return Err(ProtocolError::PayloadTooLong(payload.len()));
    }
    let mut frame = Vec::with_capacity(8 + payload.len());
    frame.extend_from_slice(&RESPONSE_HEADER);
    frame.push(cmd);
    frame.push(status);
    frame.push(payload.len() as u8);
    frame.extend_from_slice(payload);
    let crc = crc16_ccitt_false(&frame[3..]);
    frame.extend_from_slice(&crc.to_le_bytes());
    Ok(frame)
}

/// Payload length of a hardware notification for a given command. Taken from
/// Gadgetbridge source evidence (`hardwareFrameDataLength`) — unverified on hardware.
pub fn notification_payload_len(cmd: u8) -> u8 {
    match cmd {
        0x01 => 3,
        0x08 => 0,
        0x09 => 2,
        _ => 1,
    }
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct ResponseFrame {
    pub command: u8,
    /// Non-zero means success (Gadgetbridge uses `status != 0`).
    pub status: u8,
    pub payload: Vec<u8>,
    pub crc_valid: bool,
    pub raw: Vec<u8>,
}

impl ResponseFrame {
    pub fn is_ok(&self) -> bool {
        self.status != 0
    }
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct NotificationFrame {
    /// Byte at offset 3 (subsystem/type in available evidence).
    pub kind: u8,
    /// Byte at offset 4 (command/action).
    pub command: u8,
    pub payload: Vec<u8>,
    pub raw: Vec<u8>,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub enum Frame {
    Response(ResponseFrame),
    Notification(NotificationFrame),
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
enum HeaderKind {
    Response,
    Notification,
}

/// Incremental frame decoder. Feed it arbitrary chunks of bytes from the
/// RFCOMM stream; call [`FrameDecoder::next_frame`] until it returns `None`.
#[derive(Debug, Default)]
pub struct FrameDecoder {
    buffer: Vec<u8>,
    /// Bytes discarded while searching for a valid header (diagnostics/tests).
    discarded: usize,
}

impl FrameDecoder {
    pub fn new() -> Self {
        Self::default()
    }

    pub fn push(&mut self, data: &[u8]) {
        self.buffer.extend_from_slice(data);
    }

    pub fn buffered_len(&self) -> usize {
        self.buffer.len()
    }

    pub fn discarded_bytes(&self) -> usize {
        self.discarded
    }

    /// Drop buffered bytes that cannot start a frame header, keeping at most
    /// a possible 2-byte header prefix. Returns the number of bytes dropped.
    /// Call this when a read times out so junk cannot grow the buffer.
    pub fn trim_junk(&mut self) -> usize {
        match find_header(&self.buffer) {
            Some((offset, _)) => {
                if offset > 0 {
                    self.discarded += offset;
                    self.buffer.drain(..offset);
                }
                offset
            }
            None => {
                let keep = self.buffer.len().min(2);
                let drop_count = self.buffer.len() - keep;
                self.discarded += drop_count;
                self.buffer.drain(..drop_count);
                drop_count
            }
        }
    }

    pub fn next_frame(&mut self) -> Option<Frame> {
        let (offset, kind) = find_header(&self.buffer)?;
        if offset > 0 {
            self.discarded += offset;
            self.buffer.drain(..offset);
        }
        match kind {
            HeaderKind::Response => {
                if self.buffer.len() < 6 {
                    return None;
                }
                let payload_len = self.buffer[5] as usize;
                let total = 8 + payload_len;
                if self.buffer.len() < total {
                    return None;
                }
                let raw: Vec<u8> = self.buffer.drain(..total).collect();
                let command = raw[3];
                let status = raw[4];
                let payload = raw[6..6 + payload_len].to_vec();
                let received = u16::from_le_bytes([raw[total - 2], raw[total - 1]]);
                let computed = crc16_ccitt_false(&raw[3..total - 2]);
                Some(Frame::Response(ResponseFrame {
                    command,
                    status,
                    payload,
                    crc_valid: received == computed,
                    raw,
                }))
            }
            HeaderKind::Notification => {
                if self.buffer.len() < 5 {
                    return None;
                }
                let command = self.buffer[4];
                let total = 5 + notification_payload_len(command) as usize;
                if self.buffer.len() < total {
                    return None;
                }
                let raw: Vec<u8> = self.buffer.drain(..total).collect();
                Some(Frame::Notification(NotificationFrame {
                    kind: raw[3],
                    command,
                    payload: raw[5..].to_vec(),
                    raw,
                }))
            }
        }
    }

}

fn find_header(buffer: &[u8]) -> Option<(usize, HeaderKind)> {
    let mut i = 0;
    while i + 2 < buffer.len() {
        if buffer[i..].starts_with(&RESPONSE_HEADER) {
            return Some((i, HeaderKind::Response));
        }
        if buffer[i..].starts_with(&NOTIFICATION_HEADER) {
            return Some((i, HeaderKind::Notification));
        }
        i += 1;
    }
    None
}

/// Trim bytes that cannot start a header, keeping a possible 2-byte prefix.
/// Called by the connection layer after a read returns no complete frame.
pub fn discard_unframed_prefix(buffer: &mut Vec<u8>) -> usize {
    match find_header(buffer) {
        Some((offset, _)) => {
            if offset > 0 {
                buffer.drain(..offset);
                offset
            } else {
                0
            }
        }
        None => {
            let keep = buffer.len().min(2);
            let discard = buffer.len() - keep;
            buffer.drain(..discard);
            discard
        }
    }
}

/// Decode the 22-byte status response payload into a [`DeviceState`].
pub fn parse_status(payload: &[u8]) -> Result<DeviceState, ProtocolError> {
    if payload.len() < STATUS_MIN_LEN {
        return Err(ProtocolError::InvalidPayload(format!(
            "status payload is {} bytes, expected at least {}",
            payload.len(),
            STATUS_MIN_LEN
        )));
    }
    let battery_level = if payload[ST_BATTERY] <= 100 {
        Some(payload[ST_BATTERY])
    } else {
        None
    };
    let anc_raw = payload[ST_ANC];
    let eq_raw = payload[ST_EQ];
    let state = DeviceState {
        battery: BatteryInfo {
            level: battery_level,
            charging: None,
            charging_supported: false,
        },
        anc_mode: anc_mode_from_wire(anc_raw),
        anc_raw,
        eq_preset: eq_preset_from_code(eq_raw),
        eq_raw,
        audio: AudioSettings {
            game_mode: payload[ST_GAME] != 0,
            spatial_audio: payload[ST_SPATIAL] != 0,
            high_quality_enabled: payload[ST_HIGH_QUALITY] != 0,
            dual_link_enabled: payload[ST_DUAL_LINK] != 0,
        },
        raw_status: payload.to_vec(),
        voice_prompt: voice_prompt_label(payload[ST_VOICE]),
        prompt_volume: payload[ST_PROMPT_VOLUME],
        button_single: button_action_label(payload[ST_BUTTONS]),
        button_hold: button_action_label(payload[ST_BUTTONS + 3]),
    };
    Ok(state)
}

/// Labels for voice prompt language byte (status offset 16).
pub fn voice_prompt_label(raw: u8) -> String {
    match raw {
        0x00 => "English".to_string(),
        0x01 => "Chinese".to_string(),
        0x02 => "Voice tones".to_string(),
        other => format!("Unrecognized (0x{other:02X})"),
    }
}

/// Labels for the button action byte (status offset 8).
pub fn button_action_label(raw: u8) -> Option<String> {
    match raw {
        0x00 => Some("None".to_string()),
        0x07 => Some("Game mode".to_string()),
        0x08 => Some("Noise control".to_string()),
        0x0B => Some("Spatial audio".to_string()),
        other => Some(format!("Action 0x{other:02X}")),
    }
}

/// Parsed version response. The field layout of the 6-byte response is not
/// confirmed, so the candidate string is explicitly labelled unconfirmed in
/// the UI and never used for compatibility decisions.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct FirmwareReport {
    pub raw: Vec<u8>,
    pub candidate: Option<String>,
}

/// Parse the response to command `0x01`.
///
/// Captured HP203 payload: `00 05 07 00 00 00`. Interpreting byte 0 as status
/// and bytes 1..=3 as major/minor/patch yields the candidate `5.7.0`; other
/// sources parse the first three bytes. The ambiguity is documented rather
/// than hidden.
pub fn parse_firmware(payload: &[u8]) -> FirmwareReport {
    let raw = payload.to_vec();
    let mut candidate = None;
    if payload.len() >= 4 && payload[0] == 0 && (payload[1] != 0 || payload[2] != 0 || payload[3] != 0) {
        candidate = Some(format!("{}.{}.{}", payload[1], payload[2], payload[3]));
    } else if payload.len() >= 3 && (payload[0] != 0 || payload[1] != 0 || payload[2] != 0) {
        candidate = Some(format!("{}.{}.{}", payload[0], payload[1], payload[2]));
    }
    if candidate.is_none() {
        let end = payload.iter().position(|&b| b == 0).unwrap_or(payload.len());
        let text: String = payload[..end]
            .iter()
            .map(|&b| b as char)
            .filter(|c| !c.is_control())
            .collect();
        if !text.is_empty() {
            candidate = Some(text);
        }
    }
    FirmwareReport { raw, candidate }
}

/// One entry of the multi-frame response to command `0x0D`.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct DeviceListEntry {
    pub total: u8,
    pub index: u8,
    pub name: String,
    pub address: String,
}

/// Parse one connected-device list frame payload.
///
/// Layout (verified against two frames captured from the HP203):
/// `total | index | utf8 name ... | 6-byte MAC in reverse order`.
pub fn parse_device_entry(payload: &[u8]) -> Result<DeviceListEntry, ProtocolError> {
    if payload.len() < 9 {
        return Err(ProtocolError::InvalidPayload(format!(
            "device list entry is {} bytes, expected at least 9",
            payload.len()
        )));
    }
    let total = payload[0];
    let index = payload[1];
    let name_end = payload.len() - 6;
    let name_bytes = &payload[2..name_end];
    let name = String::from_utf8_lossy(name_bytes)
        .trim_matches('\0')
        .to_string();
    let mac = &payload[name_end..];
    let address = format!(
        "{:02X}:{:02X}:{:02X}:{:02X}:{:02X}:{:02X}",
        mac[5], mac[4], mac[3], mac[2], mac[1], mac[0]
    );
    Ok(DeviceListEntry {
        total,
        index,
        name,
        address,
    })
}

/// Convert a parsed list entry to the shared model.
pub fn to_dual_link_device(entry: DeviceListEntry) -> DualLinkDevice {
    DualLinkDevice {
        index: entry.index,
        name: entry.name,
        address: entry.address,
    }
}

/// Filter predicate for HP203 candidate devices (case-insensitive).
///
/// The actual unit reports `UGREEN HiTune Max5c` in the Windows registry, while
/// Gadgetbridge documentation calls it `HiTune Max 5c`. Unrelated Bluetooth
/// devices are never returned by discovery.
pub fn is_hp203_name(name: &str) -> bool {
    let lower = name.to_lowercase();
    lower.contains("hitune")
        || lower.contains("hp203")
        || lower.contains("max5c")
        || lower.contains("max 5c")
        || lower.contains("max 5")
}

/// Parse a colon-separated Bluetooth address into its six bytes.
pub fn parse_mac(address: &str) -> Result<[u8; 6], ProtocolError> {
    let parts: Vec<&str> = address.split(':').collect();
    if parts.len() != 6 {
        return Err(ProtocolError::InvalidPayload(format!(
            "invalid Bluetooth address: {address}"
        )));
    }
    let mut out = [0u8; 6];
    for (i, part) in parts.iter().enumerate() {
        if part.len() != 2 {
            return Err(ProtocolError::InvalidPayload(format!(
                "invalid Bluetooth address: {address}"
            )));
        }
        out[i] = u8::from_str_radix(part, 16).map_err(|_| {
            ProtocolError::InvalidPayload(format!("invalid Bluetooth address: {address}"))
        })?;
    }
    Ok(out)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn hex(text: &str) -> Vec<u8> {
        text.split_whitespace()
            .map(|byte| u8::from_str_radix(byte, 16).expect("valid hex"))
            .collect()
    }

    #[test]
    fn crc_check_values() {
        assert_eq!(crc16_modbus(b"123456789"), 0x4B37);
        assert_eq!(crc16_ccitt_false(b"123456789"), 0x29B1);
    }

    #[test]
    fn captured_requests_reencode_exactly() {
        assert_eq!(get_status(), hex("aa bb cc 04 01 00 31 91"));
        assert_eq!(get_version(), hex("aa bb cc 01 01 00 21 90"));
        assert_eq!(get_devices(), hex("aa bb cc 0d 01 00 e1 93"));
    }

    #[test]
    fn setter_frames_use_verified_command_ids() {
        let frame = set_anc(AncMode::Deep).unwrap();
        assert_eq!(frame[..5], [0xAA, 0xBB, 0xCC, CMD_ANC, 0x01]);
        assert_eq!(frame[5], 0xA1);
        assert_eq!(set_anc(AncMode::Adaptive).unwrap()[5], 0xD1);
        assert_eq!(set_anc(AncMode::Off).unwrap()[5], 0xD0);
        assert_eq!(set_anc(AncMode::Transparency).unwrap()[5], 0xD2);
        assert_eq!(set_anc(AncMode::Medium).unwrap()[5], 0xB1);
        assert_eq!(set_anc(AncMode::Light).unwrap()[5], 0xC1);
        assert_eq!(set_anc(AncMode::Unknown).unwrap_err(), ProtocolError::UnsupportedMode);

        let eq = set_eq(EqPreset::Pop).unwrap();
        assert_eq!(eq[..5], [0xAA, 0xBB, 0xCC, CMD_EQ, 0x01]);
        assert_eq!(eq[5], 0x03);

        assert_eq!(set_game_mode(true)[..5], [0xAA, 0xBB, 0xCC, CMD_GAME_MODE, 0x01]);
        assert_eq!(set_game_mode(false)[5], 0x00);
        assert_eq!(set_spatial_audio(true)[..5], [0xAA, 0xBB, 0xCC, CMD_SPATIAL_AUDIO, 0x01]);
        assert_eq!(set_spatial_audio(false)[5], 0x00);
    }

    #[test]
    fn encode_command_rejects_oversized_payload() {
        let err = encode_command(0x99, &vec![0u8; 256]).unwrap_err();
        assert_eq!(err, ProtocolError::PayloadTooLong(256));
    }

    #[test]
    fn response_frame_with_valid_crc_decodes() {
        let bytes = hex("dd ee ff 04 01 16 28 ff ff a1 00 01 01 00 08 00 00 07 00 00 00 00 00 00 00 09 00 00 64 02");
        let mut decoder = FrameDecoder::new();
        decoder.push(&bytes);
        let Frame::Response(frame) = decoder.next_frame().expect("frame") else {
            panic!("expected response");
        };
        assert_eq!(frame.command, CMD_STATUS);
        assert_eq!(frame.status, 0x01);
        assert!(frame.is_ok());
        assert!(frame.crc_valid);
        assert_eq!(frame.payload.len(), 22);
        let state = parse_status(&frame.payload).unwrap();
        assert_eq!(state.battery.level, Some(40));
        assert_eq!(state.battery.charging, None);
        assert!(!state.battery.charging_supported);
        assert_eq!(state.anc_mode, AncMode::Deep);
        assert_eq!(state.anc_raw, 0xA1);
        assert_eq!(state.eq_preset, EqPreset::Classic);
        assert!(state.audio.game_mode);
        assert!(state.audio.dual_link_enabled);
        assert!(!state.audio.spatial_audio);
        assert!(!state.audio.high_quality_enabled);
        assert_eq!(state.voice_prompt, "English");
        assert_eq!(state.prompt_volume, 9);
        assert_eq!(state.button_single.as_deref(), Some("Noise control"));
        assert_eq!(state.button_hold.as_deref(), Some("Game mode"));
        assert_eq!(state.raw_status.len(), 22);
    }

    #[test]
    fn corrupted_crc_is_flagged_not_panicked() {
        let mut bytes = hex("dd ee ff 01 01 06 00 05 07 00 00 00 dd 67");
        bytes[13] ^= 0xFF;
        let mut decoder = FrameDecoder::new();
        decoder.push(&bytes);
        let Frame::Response(frame) = decoder.next_frame().unwrap() else {
            panic!();
        };
        assert!(!frame.crc_valid);
        assert_eq!(frame.command, CMD_VERSION);
    }

    #[test]
    fn request_roundtrip_and_checksum_validation() {
        let frame = get_status();
        let decoded = decode_request(&frame).unwrap();
        assert_eq!(decoded.command, CMD_STATUS);
        assert_eq!(decoded.payload, vec![0x00]);
        let mut corrupt = frame.clone();
        corrupt[6] ^= 0x01;
        assert!(matches!(decode_request(&corrupt), Err(ProtocolError::BadChecksum { .. })));
    }

    #[test]
    fn encode_response_matches_captured_frames() {
        let payload = hex("28 ff ff a1 00 01 01 00 08 00 00 07 00 00 00 00 00 00 00 09 00 00");
        let encoded = encode_response(CMD_STATUS, 0x01, &payload).unwrap();
        assert_eq!(
            encoded,
            hex("dd ee ff 04 01 16 28 ff ff a1 00 01 01 00 08 00 00 07 00 00 00 00 00 00 00 09 00 00 64 02")
        );
    }

    #[test]
    fn version_response_matches_capture() {
        let bytes = hex("dd ee ff 01 01 06 00 05 07 00 00 00 dd 67");
        let mut decoder = FrameDecoder::new();
        decoder.push(&bytes);
        let Frame::Response(frame) = decoder.next_frame().unwrap() else {
            panic!();
        };
        assert!(frame.crc_valid);
        let report = parse_firmware(&frame.payload);
        assert_eq!(report.candidate.as_deref(), Some("5.7.0"));
        assert_eq!(report.raw, vec![0x00, 0x05, 0x07, 0x00, 0x00, 0x00]);
    }

    #[test]
    fn device_list_entries_decode_and_crc_is_flagged() {
        let bytes = hex("dd ee ff 0d 01 0e 02 01 51 54 49 54 50 43 ec 2e 75 10 a8 c0 8b 21");
        let mut decoder = FrameDecoder::new();
        decoder.push(&bytes);
        let Frame::Response(frame) = decoder.next_frame().unwrap() else {
            panic!();
        };
        assert_eq!(frame.command, CMD_DEVICES);
        // Captured trailer does not validate as CRC-16 — flagged, not hidden.
        assert!(!frame.crc_valid);
        let entry = parse_device_entry(&frame.payload).unwrap();
        assert_eq!(entry.total, 2);
        assert_eq!(entry.index, 1);
        assert_eq!(entry.name, "QTITPC");
        assert_eq!(entry.address, "C0:A8:10:75:2E:EC");

        let second = hex("dd ee ff 0d 01 0e 02 02 71 74 69 74 70 63 66 fb 38 94 7a ac e3 89");
        let mut decoder = FrameDecoder::new();
        decoder.push(&second);
        let Frame::Response(frame) = decoder.next_frame().unwrap() else {
            panic!();
        };
        let entry = parse_device_entry(&frame.payload).unwrap();
        assert_eq!(entry.total, 2);
        assert_eq!(entry.index, 2);
        assert_eq!(entry.name, "qtitpc");
        assert_eq!(entry.address, "AC:7A:94:38:FB:66");
    }

    #[test]
    fn decoder_handles_fragmentation_prefix_noise_and_multiple_frames() {
        let status = hex("dd ee ff 04 01 16 28 ff ff a1 00 01 01 00 08 00 00 07 00 00 00 00 00 00 00 09 00 00 64 02");
        let mut decoder = FrameDecoder::new();
        decoder.push(&[0x00, 0x11, 0x22]); // noise
        decoder.push(&status[..4]);
        assert!(decoder.next_frame().is_none());
        decoder.push(&status[4..17]);
        assert!(decoder.next_frame().is_none());
        decoder.push(&status[17..]);
        let first = decoder.next_frame().unwrap();
        assert!(matches!(first, Frame::Response(ref f) if f.command == CMD_STATUS));
        assert_eq!(decoder.discarded_bytes(), 3);
    }

    #[test]
    fn hardware_notification_frame_uses_source_evidence_table() {
        // 0x0B (high-quality notify) payload length 1 -> 6 bytes total.
        let bytes = hex("85 86 87 02 0b 01");
        let mut decoder = FrameDecoder::new();
        decoder.push(&bytes);
        let Frame::Notification(frame) = decoder.next_frame().unwrap() else {
            panic!("expected notification");
        };
        assert_eq!(frame.kind, 0x02);
        assert_eq!(frame.command, 0x0B);
        assert_eq!(frame.payload, vec![0x01]);
    }

    #[test]
    fn invalid_status_payloads_return_errors() {
        assert!(matches!(parse_status(&[0u8; 20]), Err(ProtocolError::InvalidPayload(_))));
        let mut payload = vec![0u8; 22];
        payload[0] = 101;
        payload[3] = 0xE1; // unknown mode for depth E
        payload[4] = 0x44; // unknown EQ
        let state = parse_status(&payload).unwrap();
        assert_eq!(state.battery.level, None);
        assert_eq!(state.anc_mode, AncMode::Unknown);
        assert_eq!(state.eq_preset, EqPreset::Unknown);
    }

    #[test]
    fn device_list_rejects_short_payload() {
        assert!(matches!(parse_device_entry(&[0u8; 8]), Err(ProtocolError::InvalidPayload(_))));
    }

    #[test]
    fn anc_round_trips_all_selectable_modes() {
        for mode in AncMode::SELECTABLE {
            let wire = anc_wire_value(mode).unwrap();
            assert_eq!(anc_mode_from_wire(wire), mode, "mode {mode:?}");
        }
        // Depth-preserving transparency/off values reported by other sources.
        assert_eq!(anc_mode_from_wire(0xA0), AncMode::Off);
        assert_eq!(anc_mode_from_wire(0xA2), AncMode::Transparency);
        assert_eq!(anc_mode_from_wire(0x00), AncMode::Off);
        assert_eq!(anc_mode_from_wire(0xD0), AncMode::Off);
        assert_eq!(anc_mode_from_wire(0xD2), AncMode::Transparency);
    }

    #[test]
    fn eq_codes_round_trip() {
        for preset in EqPreset::ALL {
            let code = eq_wire_value(preset).unwrap();
            assert_eq!(eq_preset_from_code(code), preset);
        }
        assert_eq!(eq_preset_from_code(8), EqPreset::Unknown);
    }

    #[test]
    fn hp203_name_filter() {
        assert!(is_hp203_name("UGREEN HiTune Max5c"));
        assert!(is_hp203_name("UGREEN HiTune Max 5c"));
        assert!(is_hp203_name("HP203"));
        assert!(is_hp203_name("UGREEN Max5c"));
        assert!(!is_hp203_name("UGREEN Studio Pro"));
        assert!(!is_hp203_name("Galaxy Buds"));
        assert!(!is_hp203_name(""));
    }

    #[test]
    fn mac_parser() {
        assert_eq!(parse_mac("18:E4:F4:1E:B4:E8").unwrap(), [0x18, 0xE4, 0xF4, 0x1E, 0xB4, 0xE8]);
        assert!(parse_mac("18:E4:F4").is_err());
        assert!(parse_mac("18:E4:F4:1E:B4:ZZ").is_err());
    }
}
