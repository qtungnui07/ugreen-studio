//! Opt-in smoke test against a REAL UGREEN HiTune Max5c (HP203).
//!
//! This test is `#[ignore]` so `cargo test --workspace` never touches hardware.
//! It runs only when explicitly requested and an address is supplied:
//!
//! ```text
//! $env:UGREEN_HARDWARE_ADDR = "18:E4:F4:1E:B4:E8"
//! cargo test -p device-manager --test hardware_smoke -- --ignored --nocapture
//! ```
//!
//! The test changes one setting at a time (ANC, EQ, Game Mode, Spatial Audio),
//! verifies each change through the read-back state reported by the headphones,
//! and restores the original value afterwards. If the original value is not
//! representable (an `Unknown` mode), that field is left untouched.

use device_manager::DeviceManager;
use shared_models::{AncMode, EqPreset};
use std::sync::Arc;
use std::time::Duration;

fn manager() -> Arc<DeviceManager> {
    DeviceManager::new(Arc::new(|_| {}))
}

fn hardware_address() -> String {
    std::env::var("UGREEN_HARDWARE_ADDR")
        .expect("set UGREEN_HARDWARE_ADDR to the paired HiTune Max5c Bluetooth address")
}

#[test]
#[ignore = "requires a real HiTune Max5c; set UGREEN_HARDWARE_ADDR and run with --ignored"]
fn hp203_live_readback_round_trip() {
    let address = hardware_address();
    let mgr = manager();
    mgr.connect(&address, None).expect("connect real HP203 over RFCOMM");
    std::thread::sleep(Duration::from_millis(200));

    let initial = mgr.refresh().expect("initial status read");
    println!(
        "initial: battery={:?} anc={:?} eq={:?} game={} spatial={} hi_res={} dual={} fw={:?}",
        initial.battery.level,
        initial.anc_mode,
        initial.eq_preset,
        initial.audio.game_mode,
        initial.audio.spatial_audio,
        initial.audio.high_quality_enabled,
        initial.audio.dual_link_enabled,
        mgr.snapshot().device.and_then(|d| d.firmware_version),
    );

    // --- Noise control -----------------------------------------------------
    if initial.anc_mode != AncMode::Unknown {
        let target = if initial.anc_mode == AncMode::Deep {
            AncMode::Light
        } else {
            AncMode::Deep
        };
        let changed = mgr.set_anc(target).expect("set ANC on hardware");
        assert_eq!(changed.anc_mode, target, "ANC read-back mismatch after set");
        println!("ANC: {:?} -> {:?} confirmed by status read", initial.anc_mode, changed.anc_mode);
        let restored = mgr.set_anc(initial.anc_mode).expect("restore ANC");
        assert_eq!(restored.anc_mode, initial.anc_mode, "ANC restore read-back mismatch");
    } else {
        println!("ANC: initial mode unknown ({:#04x}); skipped", initial.anc_raw);
    }

    // --- Equalizer preset --------------------------------------------------
    if initial.eq_preset != EqPreset::Unknown {
        let target = if initial.eq_preset == EqPreset::Bass {
            EqPreset::Rock
        } else {
            EqPreset::Bass
        };
        let changed = mgr.set_eq(target).expect("set EQ on hardware");
        assert_eq!(changed.eq_preset, target, "EQ read-back mismatch after set");
        println!("EQ: {:?} -> {:?} confirmed by status read", initial.eq_preset, changed.eq_preset);
        let restored = mgr.set_eq(initial.eq_preset).expect("restore EQ");
        assert_eq!(restored.eq_preset, initial.eq_preset, "EQ restore read-back mismatch");
    } else {
        println!("EQ: initial preset unknown ({:#04x}); skipped", initial.eq_raw);
    }

    // --- Game mode ---------------------------------------------------------
    let target_game = !initial.audio.game_mode;
    let changed = mgr.set_game_mode(target_game).expect("set Game Mode on hardware");
    assert_eq!(changed.audio.game_mode, target_game, "Game Mode read-back mismatch");
    println!("Game: {} -> {} confirmed by status read", initial.audio.game_mode, changed.audio.game_mode);
    let restored = mgr.set_game_mode(initial.audio.game_mode).expect("restore Game Mode");
    assert_eq!(restored.audio.game_mode, initial.audio.game_mode, "Game Mode restore mismatch");

    // --- Spatial audio (evidence was source-only before this run) ----------
    let target_spatial = !initial.audio.spatial_audio;
    let changed = mgr.set_spatial_audio(target_spatial).expect("set Spatial Audio on hardware");
    assert_eq!(
        changed.audio.spatial_audio, target_spatial,
        "Spatial Audio read-back mismatch — command 0x12 evidence does not hold on this firmware"
    );
    println!(
        "Spatial: {} -> {} confirmed by status read",
        initial.audio.spatial_audio, changed.audio.spatial_audio
    );
    let restored = mgr.set_spatial_audio(initial.audio.spatial_audio).expect("restore Spatial Audio");
    assert_eq!(
        restored.audio.spatial_audio, initial.audio.spatial_audio,
        "Spatial Audio restore mismatch"
    );

    // --- Final full re-read ------------------------------------------------
    let final_state = mgr.refresh().expect("final status read");
    assert_eq!(final_state.anc_mode, initial.anc_mode);
    assert_eq!(final_state.eq_preset, initial.eq_preset);
    assert_eq!(final_state.audio.game_mode, initial.audio.game_mode);
    assert_eq!(final_state.audio.spatial_audio, initial.audio.spatial_audio);
    println!("final: all settings restored and re-confirmed by status read");

    mgr.disconnect().expect("disconnect");
    assert_eq!(
        mgr.snapshot().connection.phase,
        shared_models::ConnectionPhase::Disconnected
    );
}
