# Architecture

## Overview

UGREEN Studio is a Tauri 2 desktop application with a Rust workspace backend and
a React/TypeScript front end. Platform Bluetooth code is isolated from the
protocol and connection logic.

```
ugreen-studio/
├── apps/desktop/                 Tauri 2 app
│   ├── src/                      React + TypeScript + Tailwind + shadcn-style UI
│   └── src-tauri/                Tauri shell, IPC commands, event emitter
├── crates/
│   ├── shared-models/            Serializable models (serde, camelCase)
│   ├── hp203-protocol/           Pure codec: frames, CRCs, parsers, constants
│   ├── bluetooth-core/           ControlTransport trait, Windows/macOS RFCOMM, simulator
│   └── device-manager/           Session lifecycle, serialized commands, reconnection
├── docs/                         Research, protocol, setup and testing documentation
├── scripts/                      Build, test, release helpers
├── tests/                        Captured frame fixtures + fixture checks
├── README.md, LICENSE, CONTRIBUTING.md, THIRD_PARTY_NOTICES.md
```

## Dependency direction

```
apps/desktop/src (React)
        │  Tauri invoke / device://snapshot events
        ▼
apps/desktop/src-tauri
        ▼
device-manager ──► hp203-protocol
      │                  │
      ├────────────► bluetooth-core ──► platform OS Bluetooth APIs
      ▼                  │
shared-models ◄──────────┘
```

* React never contains protocol logic. It only calls typed Tauri commands and
  renders snapshots pushed by the backend.
* `hp203-protocol` has no Bluetooth, async runtime, OS or UI dependency, so its
  codec is fully unit-testable anywhere.
* `bluetooth-core` exposes a single blocking byte-stream trait,
  `ControlTransport { send, recv }`, plus `discover_platform_devices()` and
  `connect_platform()`. `#[cfg(windows)]` and `#[cfg(target_os = "macos")]`
  select the platform implementation; other targets return
  `UnsupportedPlatform`.
* `device-manager` owns all session policy: one control operation at a time,
  timeouts, read-back confirmation, polling, reconnection with bounded backoff,
  and diagnostics.

## Why RFCOMM and not BLE GATT

Research established that the HP203 control protocol runs over Bluetooth
Classic SPP on RFCOMM channel 1, not BLE GATT (see
[protocol-research.md](protocol-research.md)). Consequently:

* No `btleplug` or Tauri BLE plugin is used — they address the wrong transport.
* Windows implementation (`crates/bluetooth-core/src/windows.rs`) uses:
  * `bluetoothapis.dll` / `bthprops` Win32 APIs for adapter availability and
    discovering remembered/nearby Bluetooth Classic devices, filtered to
    HiTune Max5c name variants;
  * Winsock Bluetooth RFCOMM sockets (`AF_BTH`, `BTHPROTO_RFCOMM`) to open a
    blocking stream to the paired device on channel 1, with connect timeout.
* macOS implementation (`crates/bluetooth-core/src/macos.rs`) uses `IOBluetooth`
  (`IOBluetoothDevice`, `openRFCOMMChannel` + delegate-based read/write on a
  dedicated thread). It is compiled only on macOS and has not yet been tested
  on Mac hardware.
* The simulator (`crates/bluetooth-core/src/mock.rs`) implements the same
  `ControlTransport` trait and answers the real frame format, so the application
  can be developed without headphones. Mock sessions are always flagged
  `mock: true` and visibly labelled "Simulator" in the UI.

## Command execution and confirmation

`device-manager` enforces the core honesty rule: **a setting is only reported
as changed after the headphones confirm it**.

Sequence for a setter (e.g. ANC):

1. Serialize with the session mutex; if another operation is in flight, return
   a `busy` error after a bounded wait.
2. Send the request frame (`0x09`, payload byte).
3. Wait for the response frame with the matching command id (bounded timeout,
   fragmented reads handled by `FrameDecoder`). A non-ok status or timeout is
   returned as an error; nothing is changed in the snapshot.
4. Send `0x04` status request and parse the 22-byte payload.
5. Compare the relevant field with the requested value. Only if it matches is
   the state stored in the snapshot and emitted to the UI. A mismatch returns a
   `readback_mismatch` error.
6. Diagnostics record the confirmation line.

Every public setter (`set_anc`, `set_eq`, `set_game_mode`, `set_spatial_audio`,
`refresh`) follows this pattern. Connect performs version + status + device-list
reads before moving the phase to `Connected`.

## Connection lifecycle

`ConnectionPhase`: `Disconnected`, `Connecting`, `Connected`, `Reconnecting`,
`Error`.

* `connect(address, name)` opens the transport, synchronizes state, then
  reports `Connected`. Failures surface as structured `AppError`s with stable
  codes (`not_paired`, `adapter_unavailable`, `connection_timeout`,
  `permission_denied`, `connect_failed`, …).
* A background supervisor tick (200 ms) handles:
  * connection-loss detection and automatic reconnection when enabled:
    exponential backoff 1, 2, 4, 8, 16, 30 s (capped), unlimited attempts while
    auto-reconnect is on;
  * periodic 5 s status polling while connected (refreshes battery and detects
    on-device button changes);
  * graceful `disconnect()` (user-initiated, no auto-reconnect).
* Reconnection always re-reads full state before emitting `Connected` again, so
  the UI re-synchronizes after a link drop.
* `autoReconnect` is the only locally persisted preference
  (`preferences.json` in the app config directory). No device setting is
  modified or persisted locally without user action.

## Tauri command surface

Commands in `apps/desktop/src-tauri/src/lib.rs` (all return `AppError { code,
message }` on failure):

| Command | Behavior |
| --- | --- |
| `scan_devices(includeSimulator)` | Discover HiTune Max5c devices over Bluetooth Classic; optional simulator entry flagged `mock` |
| `stop_scan()` | Cancels an in-progress discovery |
| `connect_device(address, name)` | Opens and synchronizes a control session |
| `disconnect_device()` | Closes the control session |
| `get_snapshot()` | Full `DeviceSnapshot` (connection, device, state, dualLink, features, diagnostics) |
| `get_connection_state()`, `get_battery()`, `get_device_info()`, `get_anc_state()`, `get_eq_preset()`, `get_supported_features()`, `get_dual_connection_state()` | Read-only projections of the snapshot |
| `refresh_device()` | Fresh status read; returns confirmed state |
| `set_anc_mode(mode)` | Send + confirm; returns confirmed state |
| `set_eq_preset(preset)` | Send + confirm; returns confirmed state |
| `set_game_mode(enabled)` | Send + confirm; returns confirmed state |
| `set_spatial_audio(enabled)` | Send + confirm; returns confirmed state |
| `set_auto_reconnect(enabled)` | Local preference; returns connection status |
| `get_app_info()` | Version, protocol version, target device, license, repo URL |

Events: the backend emits `device://snapshot` with a complete
`DeviceSnapshot` whenever connection state, device state, dual link, or
diagnostics change. The front end stores the latest snapshot; actions are
awaited and never optimistically mutate device state.

## Front-end structure

```
apps/desktop/src/
├── App.tsx                 layout: nav strip, studio/3D overview or section view, error/notice banner, device dialog
├── hooks/useDevice.ts      snapshot subscription, command wrappers, pending/error state
├── lib/api.ts              typed Tauri invoke wrappers
├── lib/types.ts            TypeScript mirror of shared-models
├── lib/labels.ts           ANC/EQ presentation metadata
├── components/             NavStrip, Headphone3D (three.js), ConnectPanel, StatusPill, Panel, ui/*
└── views/                  Overview (3D studio + quick dock), NoiseControl, Equalizer, Audio, DeviceSettings, About
```

UI rules implemented:

* "Connected" appears only after the backend reports `connected` following a
  successful synchronization.
* Controls disable while disconnected or while another command is pending.
* Toggles wait for the confirmed snapshot to change; there is no optimistic
  flip (so a failed command leaves the switch at the device-reported value and
  shows the error banner).
* Pending actions show a spinner and the snapshot refresh at completion.
* Features without verified implementation show "Not yet supported"; features
  implemented from source evidence without hardware confirmation carry the
  "Implementation available — hardware verification pending" badge.
* Simulator sessions are visibly marked in the top bar, studio header, dock and
  device settings.
* The palette follows the OS light/dark preference (design tokens in
  `index.css`). The 3D stage reads its accent and shell colours from those CSS
  tokens and reacts only to the confirmed device snapshot; Game Mode switches
  the accent to violet.

## Error handling

* Rust uses `Result` throughout the codec and manager; no `unwrap()` in
  production paths (poisoned mutexes recover with `into_inner()`).
* Protocol errors (`ProtocolError`) are distinct from transport errors
  (`TransportError`) and user-facing `AppError { code, message }`.
* Commands reject unknown or unencodable modes before any bytes are sent
  (`UnsupportedMode`), so an "Unknown" device value can never be echoed back.
* Logging/diagnostics contain only lifecycle and protocol notes; no Bluetooth
  keys, pairing secrets or unrelated device data.

## Packaging

* Tauri bundle config (`apps/desktop/src-tauri/tauri.conf.json`) builds an NSIS
  installer on Windows and a DMG on macOS; `Info.plist` provides
  `NSBluetoothAlwaysUsageDescription` for macOS.
* Application icons are generated into `apps/desktop/src-tauri/icons/`.
* Release optimization profile in the workspace `Cargo.toml` (`opt-level = "s"`,
  thin LTO, strip).
