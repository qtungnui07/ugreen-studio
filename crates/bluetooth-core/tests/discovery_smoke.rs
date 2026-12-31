//! Opt-in live discovery check against a real paired HiTune Max5c.
//!
//! ```text
//! cargo test -p bluetooth-core --test discovery_smoke -- --ignored --nocapture
//! ```
//!
//! Requires the headphones to be paired in the OS Bluetooth settings. The test
//! is `#[ignore]` so the normal suite never touches Bluetooth.

use bluetooth_core::discover_platform_devices;
use std::sync::atomic::AtomicBool;

#[test]
#[ignore = "requires a paired HiTune Max5c and a Bluetooth Classic adapter"]
fn discovers_paired_hitune_max5c() {
    let cancel = AtomicBool::new(false);
    let devices = discover_platform_devices(&cancel)
        .expect("platform discovery should succeed on a Bluetooth-capable host");

    for device in &devices {
        println!(
            "discovered: name={:?} address={} paired={} rssi={:?} mock={}",
            device.name, device.address, device.paired, device.rssi, device.mock
        );
    }

    assert!(
        devices.iter().all(|d| !d.mock),
        "real discovery must never return the simulator"
    );
    assert!(
        devices
            .iter()
            .any(|d| d.name.to_lowercase().contains("hitune") || d.name.to_lowercase().contains("max5c")),
        "expected the paired HiTune Max5c among discovered devices"
    );
}
