# UGREEN Studio

A native desktop companion for the **UGREEN HiTune Max5c** headphones (hardware
model **HP203**), built with Tauri 2, React/TypeScript and Rust. It talks to the
real headphones — battery, noise control, equalizer presets, game mode, spatial
audio, dual-link status and firmware information — without replacing or
interfering with the operating system's Bluetooth audio connection.

> Independent open-source project (MIT). Not affiliated with UGREEN Group.
> Windows is implemented and tested on real HP203 hardware; the macOS path is
> implemented but not yet built or verified on a Mac (see *Current limitations*).

## Supported device

| | |
| --- | --- |
| Product | UGREEN HiTune Max5c |
| Hardware model | HP203 |
| Control transport | **Bluetooth Classic RFCOMM channel 1** (SPP `00001101-0000-1000-8000-00805F9B34FB`) |
| Not used for control | BLE GATT — the HP203 control protocol is not BLE (no GATT UUIDs exist for it) |

Discovery matches the headphone name case-insensitively (`HiTune Max5c`,
`HiTune Max 5c`, spaced variants) and Windows PnP device identifiers. Unrelated
devices are never shown or touched.

## Supported features

| Feature | Status | Notes |
| --- | --- | --- |
| Battery percentage | VERIFIED | Read from status frame, refreshed after every control action |
| Charging state | UNSUPPORTED | Not present in the HP203 status layout; UI says so |
| Noise control | VERIFIED | Off, Transparency, Deep, Medium, Light, Adaptive — each confirmed by read-back |
| EQ presets | VERIFIED | Classic, Jazz, Electronic, Pop, Classical, Rock, Bass, Treble |
| Custom EQ | UNSUPPORTED | No verified band-gain protocol; no fake sliders |
| Game Mode | VERIFIED | Toggle confirmed by read-back |
| Spatial Audio | VERIFIED (toggle) | Toggle confirmed by read-back; audible effect not measured |
| Hi-Res / LDAC flag | PARTIALLY VERIFIED | Headset-side flag is read; OS negotiates the audio codec |
| Dual Link / multipoint | VERIFIED (read only) | Connection flag + device list shown; toggle not exposed |
| Firmware version | PARTIALLY VERIFIED | Field layout ambiguous; shown as candidate |
| Voice prompts / button mapping | PARTIALLY VERIFIED | Read-only display |
| Firmware update | UNKNOWN | Not implemented — update protocol not researched |

Full evidence levels and packet captures: [`docs/protocol-research.md`](docs/protocol-research.md).

## Installation

### Windows portable exe (nothing to install)

Grab `UGREEN-Studio-0.3.0-windows-x64-portable.exe` from the
[latest release](https://github.com/qtungnui07/ugreen-studio/releases/latest) — or
from the `UGREEN-Studio-windows-x64-portable` artifact of the latest
**Build portable Windows exe** workflow run — and double-click it. No installer,
no admin rights, no registry entries; the single exe embeds the UI and the Rust
backend. Preferences are written to
`%APPDATA%\app.ugreenstudio.desktop\preferences.json`.

Requires the Microsoft Edge WebView2 Runtime, which is preinstalled on Windows
11 and current Windows 10.

### Installers (optional)

* **Windows**: `UGREEN Studio_0.3.0_x64-setup.exe` (NSIS, per-user, no admin) or
  `UGREEN Studio_0.3.0_x64_en-US.msi` from `target/release/bundle/`.
* **macOS**: `UGREEN Studio_0.3.0_<arch>.dmg` from
  `target/release/bundle/dmg/`.

Before first use, pair the headphones in **Windows Settings → Bluetooth &
devices** (or **macOS System Settings → Bluetooth**). Windows/macOS own the
audio link; UGREEN Studio opens a separate control channel to the same paired
device.

## Using the app

The window follows the system light/dark preference. The **Studio** screen is a
rotatable 3D headphone stage (drag horizontally to rotate) with animated sound
waves and a frosted quick-control dock; the waves, colour accent and orbiting
orb react to the state the headphones actually report. Game Mode shifts the
accent from teal to violet, as in the design.

* **Top bar** — brand, section tabs (Studio, Noise, Equalizer, Audio, Device,
  About), connection status, refresh, and **Devices** (scan/connect/disconnect).
  Enable *Include simulator* to search without headphones.
* **Studio** — battery ring, firmware hint and the quick-control dock: noise
  control, EQ preset and Game Mode / Spatial audio. The pressed chip always
  reflects the last confirmed status read; while disconnected the dock is
  disabled and a Connect prompt is shown over the stage.
* **Noise** — six selectable modes; the current mode comes from the device.
* **Equalizer** — eight preset cards with the active preset from the device.
* **Audio** — Game Mode, Spatial Audio, Hi-Res/LDAC explanation, Dual Link devices.
* **Device** — model/firmware info, auto-reconnect preference,
  diagnostics log, simulator session info.
* **About** — versions, licenses, verification matrix, documentation links.

Every control is disabled until the device is connected and state-synchronised.
A control is only reported successful after the headphones report the new value
on a fresh status read; otherwise the previous value is restored in the UI and
an error is shown.

## Development setup

Prerequisites: Rust stable (MSVC on Windows), Node.js 20+, platform build tools.

```powershell
# from the repository root
cargo test --workspace        # all Rust tests, no hardware needed

cd apps\desktop
npm install
npm run typecheck
npm run lint
npm run tauri dev             # launches the desktop app
```

### No headphones? Simulator

The Rust backend includes a mock RFCOMM device (`MockTransport` in
`crates/bluetooth-core/src/mock.rs`) that speaks the real protocol byte-for-byte
and applies state changes. Enable **Include simulator** in the device selector,
scan, and connect to *HiTune Max5c (simulator)*. Simulator sessions are labelled
"Simulator" in the top bar and diagnostics — never mistaken for real hardware.

### Live hardware test (opt-in)

```powershell
$env:UGREEN_HARDWARE_ADDR = "18:E4:F4:1E:B4:E8"   # your headphone's address
cargo test -p device-manager --test hardware_smoke -- --ignored --nocapture
```

The test changes ANC, EQ, Game Mode and Spatial Audio one at a time, asserts
each change via a fresh status read, restores the original values and confirms
the restore. Do not run it during a call where audio changes would be disruptive.

## Build instructions

### Windows 10/11 x64

```powershell
.\scripts\build-windows.ps1
```

or manually:

```powershell
cd apps\desktop
npm install
npm run tauri build
```

For the portable exe only (skips the NSIS/MSI bundling and needs neither the
WiX toolset nor NSIS):

```powershell
cd apps\desktop
npm run tauri build -- --no-bundle
# -> target\release\ugreen-studio.exe, single standalone file
```

CI does the same in
[`.github/workflows/build-windows-exe.yml`](.github/workflows/build-windows-exe.yml):
on every push to `main` it runs the frontend checks and Rust tests, builds the
release exe without installers, and uploads
`UGREEN-Studio-windows-x64-portable` as a downloadable artifact. Pushing a `v*`
tag additionally attaches the exe to a GitHub release.

Details, troubleshooting and permissions: [`docs/windows-setup.md`](docs/windows-setup.md).

### macOS (Apple Silicon / Intel)

```bash
./scripts/build-macos.sh
```

Details, Bluetooth usage description, signing and notarization:
[`docs/macos-setup.md`](docs/macos-setup.md). **Not yet built or hardware-tested
on macOS in this project.**

## Project layout

```
ugreen-studio/
├── apps/desktop/            Tauri 2 shell + React/TypeScript UI (Vite, Tailwind, Radix primitives, three.js)
│   ├── src/                 React views, hooks, typed IPC wrapper, styles
│   └── src-tauri/           Tauri commands, capabilities, icons, platform metadata
├── crates/
│   ├── shared-models/       Serializable device/state/error/diagnostic models
│   ├── hp203-protocol/      Clean-room UG1 codec: CRCs, encoders, parsers, stream decoder
│   ├── bluetooth-core/      Platform transport (Windows Winsock RFCOMM, macOS IOBluetooth, Mock)
│   └── device-manager/      Session, command serialization, confirmation, reconnect, diagnostics
├── docs/                    Research, architecture, commands, platform setup, testing
├── scripts/                 Build/test scripts (PowerShell + bash)
├── tests/fixtures/          Captured HP203 frames for regression tests
├── README.md · LICENSE · CONTRIBUTING.md · THIRD_PARTY_NOTICES.md
```

More: [`docs/architecture.md`](docs/architecture.md) and
[`docs/protocol-commands.md`](docs/protocol-commands.md).

## Tests

```powershell
cargo test --workspace                    # unit + integration (mock transport)
cd apps\desktop; npm run typecheck; npm run lint; npm run build
```

Results from the latest validation run, including the live hardware round trip,
are recorded in [`docs/testing.md`](docs/testing.md).

## Troubleshooting

| Problem | Fix |
| --- | --- |
| No devices found | Pair the headphones in OS Bluetooth settings first (Windows discovery lists paired/remembered devices). Ensure Bluetooth is on. |
| Connect fails / times out | Another device may hold the SPP channel; disconnect it, or remove and re-pair the headphones. |
| "Not paired" error | Pair in Windows Settings; the control channel only opens to a paired device. |
| State doesn't refresh | Use the refresh icon in the top bar; diagnostics in Device show the raw error. |
| Audio goes to speakers | Change the Windows/macOS audio output — this app never touches audio routing. |
| Simulator connects but real device does not | Confirm Windows Bluetooth adapter supports Classic (RFCOMM), not BLE-only. |

## Current limitations

* **macOS build and hardware verification are pending.** IOBluetooth code
  compiles only on macOS and has not been run on a Mac in this project.
* Discovery on Windows lists paired/remembered devices and nearby
  discoverable devices via `bluetoothapis.dll`; RSSI is not reported for
  Classic devices (shown as `—`).
* Push notifications (`85 86 87`) are implemented and unit-tested from source
  evidence but were not observed on live hardware. State confirmation relies on
  explicit status reads.
* Dual Link toggle, voice-prompt setters and button remapping are intentionally
  not exposed.
* Firmware version byte layout is ambiguous (shown as candidate 5.7.0 on the
  test device).
* Firmware update is not implemented.
* LDAC cannot be enabled from this app; actual codec negotiation belongs to
  the OS and depends on adapter/OS support. The app only reports the
  headset-side high-quality flag.
* No custom EQ.

## Protocol research references

* [Gadgetbridge](https://github.com/Freeyourgadget/Gadgetbridge) and
  [PR #6854](https://github.com/Freeyourgadget/Gadgetbridge/pull/6854) —
  UGREEN HiTune Max5c implementation (read as reference only; AGPL-3.0, no code copied)
* [Gadgetbridge device docs: UGREEN](https://gadgetbridge.org/gadgets/headphones/ugreen/)
* [tzy3454u/ugreen-headphone-control](https://github.com/tzy3454u/ugreen-headphone-control)
* [andrewandneil/ugreen-headphone-control](https://github.com/andrewandneil/ugreen-headphone-control)
* Live captures from a paired HP203 on Windows 11 x64 (see `docs/protocol-research.md`)
* `https://github.com/ajmuj/ugreen-studio` — checked and found to be **nonexistent** (404); not used

## License

MIT — see [`LICENSE`](LICENSE) and [`THIRD_PARTY_NOTICES.md`](THIRD_PARTY_NOTICES.md).
