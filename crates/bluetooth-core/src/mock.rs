//! Built-in HP203 protocol simulator.
//!
//! This is a development / demo transport that speaks the same UG1 framing as
//! the headphones. It is always shown as **Simulator** in the UI and never
//! presented as real hardware. Initial state mirrors the values captured from a
//! real HP203 so the simulator stays faithful to the status layout.

use crate::{ControlTransport, TransportError};
use hp203_protocol::{
    anc_mode_from_wire, decode_request, encode_response, eq_preset_from_code, CMD_ANC, CMD_DEVICES,
    CMD_DUAL_LINK, CMD_EQ, CMD_GAME_MODE, CMD_HIGH_QUALITY, CMD_SPATIAL_AUDIO, CMD_STATUS,
    CMD_VERSION,
};
use shared_models::{AncMode, EqPreset, MOCK_ADDRESS};
use std::collections::VecDeque;
use std::time::Duration;

/// Status payload captured from a real HiTune Max5c (22 bytes).
const INITIAL_STATUS: [u8; 22] = [
    0x28, 0xFF, 0xFF, 0xA1, 0x00, 0x01, 0x01, 0x00, 0x08, 0x00, 0x00, 0x07, 0x00, 0x00, 0x00,
    0x00, 0x00, 0x00, 0x00, 0x09, 0x00, 0x00,
];

/// Version payload captured from a real HiTune Max5c.
const VERSION_PAYLOAD: [u8; 6] = [0x00, 0x05, 0x07, 0x00, 0x00, 0x00];

/// In-memory simulated headphones.
pub struct MockTransport {
    status: Vec<u8>,
    pending: VecDeque<u8>,
}

impl Default for MockTransport {
    fn default() -> Self {
        Self::new()
    }
}

impl MockTransport {
    pub fn new() -> Self {
        Self {
            status: INITIAL_STATUS.to_vec(),
            pending: VecDeque::new(),
        }
    }

    fn respond(&mut self, cmd: u8, status: u8, payload: &[u8]) {
        if let Ok(frame) = encode_response(cmd, status, payload) {
            self.pending.extend(frame);
        }
    }

    fn handle(&mut self, cmd: u8, payload: &[u8]) {
        match cmd {
            CMD_STATUS => {
                let status = self.status.clone();
                self.respond(CMD_STATUS, 0x01, &status);
            }
            CMD_VERSION => {
                self.respond(CMD_VERSION, 0x01, &VERSION_PAYLOAD);
            }
            CMD_ANC => match payload.first().copied() {
                Some(raw) if anc_mode_from_wire(raw) != AncMode::Unknown => {
                    self.status[3] = raw;
                    let ack = [raw];
                    self.respond(CMD_ANC, 0x01, &ack);
                }
                _ => self.respond(CMD_ANC, 0x00, &[]),
            },
            CMD_EQ => match payload.first().copied() {
                Some(code) if eq_preset_from_code(code) != EqPreset::Unknown => {
                    self.status[4] = code;
                    let ack = [code];
                    self.respond(CMD_EQ, 0x01, &ack);
                }
                _ => self.respond(CMD_EQ, 0x00, &[]),
            },
            CMD_GAME_MODE => self.toggle(CMD_GAME_MODE, 6, payload),
            CMD_DUAL_LINK => self.toggle(CMD_DUAL_LINK, 5, payload),
            CMD_HIGH_QUALITY => self.toggle(CMD_HIGH_QUALITY, 7, payload),
            CMD_SPATIAL_AUDIO => self.toggle(CMD_SPATIAL_AUDIO, 20, payload),
            CMD_DEVICES => self.device_list(),
            other => self.respond(other, 0x00, &[]),
        }
    }

    fn toggle(&mut self, cmd: u8, offset: usize, payload: &[u8]) {
        match payload.first().copied() {
            Some(value @ 0..=1) => {
                self.status[offset] = value;
                let ack = [value];
                self.respond(cmd, 0x01, &ack);
            }
            _ => self.respond(cmd, 0x00, &[]),
        }
    }

    /// Two-entry device list mirroring the layout captured from hardware:
    /// `total | index | name | 6-byte MAC (LSB first)`.
    fn device_list(&mut self) {
        let entries: [(&str, [u8; 6], u8); 2] = [
            ("Studio-PC", [0xEC, 0x2E, 0x75, 0x10, 0xA8, 0xC0], 1),
            ("Studio-Laptop", [0x66, 0xFB, 0x38, 0x94, 0x7A, 0xAC], 2),
        ];
        for (name, mac, index) in entries {
            let mut payload = vec![entries.len() as u8, index];
            payload.extend_from_slice(name.as_bytes());
            payload.extend_from_slice(&mac);
            self.respond(CMD_DEVICES, 0x01, &payload);
        }
    }
}

impl ControlTransport for MockTransport {
    fn send(&mut self, data: &[u8]) -> Result<(), TransportError> {
        match decode_request(data) {
            Ok(request) => {
                self.handle(request.command, &request.payload);
                Ok(())
            }
            Err(err) => Err(TransportError::Io(format!(
                "simulator rejected a malformed request frame: {err}"
            ))),
        }
    }

    fn recv(&mut self, _timeout: Duration) -> Result<Option<Vec<u8>>, TransportError> {
        if self.pending.is_empty() {
            return Ok(None);
        }
        // Hand back whatever is queued, like a single RFCOMM read burst.
        let chunk: Vec<u8> = self.pending.drain(..).collect();
        Ok(Some(chunk))
    }
}

/// Simulator device entry returned by discovery when the simulator is enabled.
pub fn mock_device() -> shared_models::DiscoveredDevice {
    shared_models::DiscoveredDevice {
        address: MOCK_ADDRESS.to_string(),
        name: "HiTune Max5c (Simulator)".to_string(),
        rssi: None,
        paired: true,
        mock: true,
    }
}
