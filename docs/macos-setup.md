# macOS setup and build

> Status: the macOS Bluetooth implementation exists in
> `crates/bluetooth-core/src/macos.rs` (IOBluetooth RFCOMM) and is compiled only
> on macOS, but it has **not been built or tested on a Mac** in this project yet.
> Treat the steps below as the documented build path and report issues with
> diagnostics from the Device Settings view.

## Why IOBluetooth

The HP203 control protocol runs on Bluetooth Classic RFCOMM channel 1 (SPP),
not BLE GATT. CoreBluetooth only covers BLE, so this app cannot use it for
control. `IOBluetooth` is Apple's Classic Bluetooth API and is available on
macOS 11+ (deprecated in newer SDKs but still functional).

## Prerequisites

* macOS 11 Big Sur or newer (Apple Silicon or Intel x64)
* Xcode Command Line Tools (`xcode-select --install`)
* Rust stable for the host target (`aarch64-apple-darwin` or `x86_64-apple-darwin`)
* Node.js 20 LTS or newer with npm
* Headphones paired in **System Settings → Bluetooth**

## Bluetooth permission

`apps/desktop/src-tauri/Info.plist` contains:

```xml
<key>NSBluetoothAlwaysUsageDescription</key>
<string>UGREEN Studio uses Bluetooth to open the control channel to your UGREEN HiTune Max5c headphones. Audio playback remains managed by macOS.</string>
```

`tauri.conf.json` points `bundle.macOS.infoPlist` to this file, so release
bundles include the usage description. In development, grant the permission
when macOS prompts the first time; if it was denied, re-enable it under
**System Settings → Privacy & Security → Bluetooth** for the app / terminal.

## Run in development

```bash
cd apps/desktop
npm install
npm run tauri dev
```

## Build

```bash
./scripts/build-macos.sh
```

or manually:

```bash
cd apps/desktop
npm run tauri build
```

Outputs:

* `target/release/bundle/dmg/UGREEN Studio_0.1.0_<arch>.dmg`
* `target/release/bundle/macos/UGREEN Studio.app`

Universal binary (optional): install both Rust targets and use
`rustup target add aarch64-apple-darwin x86_64-apple-darwin`, then
`npm run tauri build -- --target universal-apple-darwin`.

## Signing and notarization

Local unsigned builds run for development. For distribution outside your
machine:

1. Sign with a Developer ID Application certificate:
   `codesign --deep --force --options runtime --sign "Developer ID Application: …" "UGREEN Studio.app"`
2. Add the Bluetooth entitlement/usage description is already in `Info.plist`;
   Bluetooth does not need a separate hardened-runtime entitlement.
3. Notarize: `xcrun notarytool submit <dmg> --apple-id … --team-id … --password … --wait`
   then `xcrun stapler staple <dmg>`.

Tauri can perform signing automatically via `APPLE_CERTIFICATE`,
`APPLE_SIGNING_IDENTITY`, `APPLE_ID`, `APPLE_TEAM_ID` and `APPLE_PASSWORD`
environment variables. No certificates are bundled in this repository.

## Known limitations to verify on Mac hardware

* RFCOMM channel open and delegate-based reads/writes have not been run here.
* Discovery uses `IOBluetoothDevice.pairedDevices()` filtered to HiTune Max5c
  names; nearby unpaired inquiry is not implemented on macOS.
* Bluetooth permission denial must surface as `permission_denied`; verify the
  error text on a first-run denial.
