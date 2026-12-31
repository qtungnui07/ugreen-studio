# Testing

Two clearly separated layers:

1. **Simulated tests** — run anywhere, no headphones. Unit tests for the
   protocol codec, mock transport, device-manager state handling, Tauri-side
   serialization, and frontend type/lint/build checks.
2. **Hardware tests** — opt-in `#[ignore]` test against a real paired
   HiTune Max5c.

## Commands

```powershell
# Rust: protocol, models, bluetooth-core (mock), device-manager + Tauri adapter
cargo test --workspace

# Frontend
cd apps\desktop
npm run typecheck
npm run lint
npm run build
```

Live hardware test (mutates ANC/EQ/Game/Spatial then restores):

```powershell
$env:UGREEN_HARDWARE_ADDR = "<paired address>"
cargo test -p device-manager --test hardware_smoke -- --ignored --nocapture
```

## What is covered by simulated tests

`crates/hp203-protocol` (unit tests in `src/lib.rs`):

* CRC-16/MODBUS and CRC-16/CCITT-FALSE check vectors.
* Request frame bytes for status, version, device list, ANC modes, EQ presets,
  game mode, spatial audio.
* Response frame decoding, CRC validation, rejection status handling.
* Invalid/truncated frames, wrong header, corrupted CRC, unknown commands.
* Stream `FrameDecoder`: fragmented frames, leading noise, back-to-back
  frames, invalid response flagged `crc_valid=false`.
* Status parsing: full 22-byte HP203 frame vs captured bytes; too-short
  payloads rejected; unknown ANC/EQ bytes map to `Unknown` rather than guessing.
* Device-list frame parsing, including the opaque non-CRC trailer.
* Notification frame lengths and decoding.

`crates/shared-models`: JSON round-trip of models and error shapes.

`crates/device-manager` (uses `bluetooth-core::MockTransport`, the same
protocol frames as the real device):

* Connect requires a confirmed status read before reporting Connected.
* Battery and state parsing, simulator sessions flagged as simulated.
* `set_anc`, `set_eq`, `set_game_mode`, `set_spatial_audio` change state only
  after read-back; rejected commands produce errors and leave state unchanged.
* Concurrent commands are serialised (no overlapping exchanges).
* Disconnect transitions and reconnect attempts; failed device states produce
  errors, not success.
* Command encoding matches captured/expected wire frames.

## Hardware test record

### Device and host

* Headphones: UGREEN HiTune Max5c (HP203), paired in Windows as audio device,
  address `18:E4:F4:1E:B4:E8`.
* Host: Windows 11 x64 desktop, Realtek/Intel Bluetooth Classic adapter
  (Winsock `AF_BTH` RFCOMM).
* Date of run: 2026-12-31 (research window).

### Live test: `hp203_live_readback_round_trip`

Command:

```powershell
$env:UGREEN_HARDWARE_ADDR = "18:E4:F4:1E:B4:E8"
cargo test -p device-manager --test hardware_smoke -- --ignored --nocapture
```

Observed output:

```
initial: battery=Some(40) anc=Deep eq=Classic game=true spatial=false hi_res=false dual=true fw=Some("5.7.0")
ANC: Deep -> Light confirmed by status read
EQ: Classic -> Bass confirmed by status read
Game: true -> false confirmed by status read
Spatial: false -> true confirmed by status read
final: all settings restored and re-confirmed by status read
test hp203_live_readback_round_trip ... ok
```

Result: **PASS** (1 test, 0 failed).

Interpretation:

* Battery, ANC, EQ, Game Mode, Hi-Res/quality flag, Dual Link flag, Spatial
  Audio and candidate firmware version decoded from live responses.
* Write commands `0x09` (ANC), `0x05` (EQ), `0x08` (Game Mode) and `0x12`
  (Spatial Audio) each applied on hardware and confirmed by a fresh `0x04`
  status read, then restored and re-confirmed.
* Read-only captures for commands `0x01` (version) and `0x0D` (device list)
  were obtained during research.

### Live test: Windows discovery (`discovery_smoke`)

```powershell
cargo test -p bluetooth-core --test discovery_smoke -- --ignored --nocapture
```

Observed: `discovered: name="UGREEN HiTune Max5c" address=18:E4:F4:1E:B4:E8 paired=true rssi=None mock=false` — **PASS**.

### Not verified on hardware

* macOS IOBluetooth path (no Mac available; not even compiled here).
* RSSI is not available for Bluetooth Classic devices on Windows; the UI shows
  `—` instead of inventing a number.
* Push notifications (`85 86 87`) were not observed live.
* Dual Link toggle, voice prompt setters, custom EQ and firmware update are not
  implemented or not sent.

Run `scripts/test.ps1` (Windows) or `scripts/test.sh` (POSIX) for the full
simulated suite plus lint/type/build.
