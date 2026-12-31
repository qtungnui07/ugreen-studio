//! Regression tests against live captures stored in `tests/fixtures/hp203_captures.json`.
//!
//! These are simulated tests: the frames were captured from real hardware once,
//! but nothing here touches Bluetooth.

use hp203_protocol::*;
use serde_json::Value;
use shared_models::{AncMode, EqPreset};

fn fixtures() -> Value {
    let text = include_str!("../../../tests/fixtures/hp203_captures.json");
    serde_json::from_str(text).expect("fixture JSON is valid")
}

fn hex(text: &str) -> Vec<u8> {
    text.split_whitespace()
        .map(|b| u8::from_str_radix(b, 16).expect("valid hex byte"))
        .collect()
}

fn decode_one(bytes: &[u8]) -> Frame {
    let mut decoder = FrameDecoder::new();
    decoder.push(bytes);
    let frame = decoder.next_frame().expect("fixture decodes to one frame");
    assert!(decoder.next_frame().is_none(), "no trailing frame expected");
    assert_eq!(decoder.buffered_len(), 0, "fixture must be consumed exactly");
    frame
}

#[test]
fn every_captured_request_matches_the_codec() {
    let f = fixtures();
    let req = &f["requests"];
    let s = |key: &str| hex(req[key].as_str().unwrap());

    assert_eq!(get_status(), s("get_status"));
    assert_eq!(get_version(), s("get_version"));
    assert_eq!(get_devices(), s("get_devices"));
    assert_eq!(set_anc(AncMode::Deep).unwrap(), s("set_anc_deep"));
    assert_eq!(set_anc(AncMode::Off).unwrap(), s("set_anc_off"));
    assert_eq!(set_eq(EqPreset::Pop).unwrap(), s("set_eq_pop"));
    assert_eq!(set_game_mode(true), s("set_game_on"));
    assert_eq!(set_game_mode(false), s("set_game_off"));
    assert_eq!(set_spatial_audio(true), s("set_spatial_on"));
    assert_eq!(set_spatial_audio(false), s("set_spatial_off"));

    for (name, value) in req.as_object().expect("requests object") {
        let bytes = hex(value.as_str().expect("hex string"));
        let decoded = decode_request(&bytes).unwrap_or_else(|e| panic!("{name}: {e}"));
        assert_eq!(decoded.raw, bytes, "{name}: request round-trip");
    }
}

#[test]
fn captured_status_response_decodes_to_observed_state() {
    let f = fixtures();
    let status = &f["responses"]["status"];
    let bytes = hex(status["hex"].as_str().unwrap());
    let Frame::Response(frame) = decode_one(&bytes) else {
        panic!("expected a response frame");
    };
    assert_eq!(frame.command, CMD_STATUS);
    assert!(frame.is_ok());
    assert!(frame.crc_valid, "captured status CRC must validate");

    let state = parse_status(&frame.payload).expect("status payload parses");
    assert_eq!(state.battery.level, Some(40));
    assert_eq!(state.battery.charging, None);
    assert!(!state.battery.charging_supported);
    assert_eq!(state.anc_mode, AncMode::Deep);
    assert_eq!(state.eq_preset, EqPreset::Classic);
    assert!(state.audio.dual_link_enabled);
    assert!(state.audio.game_mode);
    assert!(!state.audio.high_quality_enabled);
    assert!(!state.audio.spatial_audio);
    assert_eq!(state.prompt_volume, 9);
    assert_eq!(state.voice_prompt, "English");
    assert_eq!(state.raw_status.len(), 22);
}

#[test]
fn captured_version_response_is_crc_valid_with_candidate_layout() {
    let f = fixtures();
    let bytes = hex(f["responses"]["version"]["hex"].as_str().unwrap());
    let Frame::Response(frame) = decode_one(&bytes) else {
        panic!("expected a response frame");
    };
    assert_eq!(frame.command, CMD_VERSION);
    assert!(frame.crc_valid, "captured version CRC must validate");
    assert_eq!(frame.payload, hex("00 05 07 00 00 00"));
    assert_eq!(parse_firmware(&frame.payload).candidate.as_deref(), Some("5.7.0"));
}

#[test]
fn captured_device_list_frames_parse_with_opaque_trailers() {
    let f = fixtures();
    let list = f["responses"]["device_list"].as_array().expect("device list");
    assert_eq!(list.len(), 2);

    for (i, expected) in [("QTITPC", "C0:A8:10:75:2E:EC"), ("qtitpc", "AC:7A:94:38:FB:66")]
        .into_iter()
        .enumerate()
    {
        let bytes = hex(list[i]["hex"].as_str().unwrap());
        let Frame::Response(frame) = decode_one(&bytes) else {
            panic!("expected a response frame");
        };
        assert_eq!(frame.command, CMD_DEVICES);
        assert!(frame.is_ok());
        assert!(
            !frame.crc_valid,
            "captured frame-final trailer is known not to be a CRC"
        );
        let entry = parse_device_entry(&frame.payload).expect("entry parses");
        assert_eq!(entry.total, 2);
        assert_eq!(entry.index, (i + 1) as u8);
        assert_eq!(entry.name, expected.0);
        assert_eq!(entry.address, expected.1);
    }
}
