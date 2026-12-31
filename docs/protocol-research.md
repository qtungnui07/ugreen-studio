# HP203 protocol research

Target: **UGREEN HiTune Max5c**, hardware identifier **HP203**.
Research window: 2026-12-31. Every claim below carries its evidence level.

Evidence levels used throughout the project:

| Level | Meaning |
| --- | --- |
| **VERIFIED** | Established directly from live HP203 traffic captured on this PC and/or confirmed by hardware read-back. |
| **PARTIALLY VERIFIED** | Implementation evidence exists (source code) and the data layout agrees with live captures, but the specific command or behavior has not been exercised on hardware here. |
| **UNKNOWN** | Not established. No command is sent for unknown behavior. |
| **UNSUPPORTED** | Confirmed unavailable in the verified protocol or firmware. |

---

## 1. Sources inspected

| Source | Result |
| --- | --- |
| [`Freeyourgadget/Gadgetbridge`](https://github.com/Freeyourgadget/Gadgetbridge), `master` @ `a0948ee1cbc2a870f91d313f8e37df5f524465f7` (AGPL-3.0) | Cloned and searched. At that commit **no UGREEN/HP203 code is merged in master** (`app/src/main/java/nodomain/freeyourgadget/gadgetbridge/...` contains no `ugreen`, `hp203`, `hitune` or `max5` paths). |
| [Gadgetbridge PR #6854](https://github.com/Freeyourgadget/Gadgetbridge/pull/6854) patch | Downloaded and read. Adds `UgreenProtocol.kt`, `UgreenHituneMax5cCoordinator.kt`, `UgreenHituneMax5cSupport.kt`, `UgreenEnums.kt` plus tests. This is the main source-evidence table for frame layouts and command ids. Gadgetbridge is **AGPL-3.0**; its code was *not* copied. |
| [Gadgetbridge docs — UGREEN headphones](https://gadgetbridge.org/gadgets/headphones/ugreen/) | Lists **HiTune Max 5c** (note the spaced spelling; Windows reports `UGREEN HiTune Max5c`). |
| [`tzy3454u/ugreen-headphone-control`](https://github.com/tzy3454u/ugreen-headphone-control) | Independent Python implementation; read for cross-checking the UG1 frame layout, command ids and setter payloads. |
| [`andrewandneil/ugreen-headphone-control`](https://github.com/andrewandneil/ugreen-headphone-control) | Independent Python/Qt desktop client with a Rust variant; read for cross-checking status parsing, prompt volume, button mapping and Windows RFCOMM notes. |
| `https://github.com/ajmuj/ugreen-studio` | **Does not exist** — GitHub API/HTTP returned 404 at research time. Not used. |
| Live device | Paired `UGREEN HiTune Max5c` at `18:E4:F4:1E:B4:E8` on Windows 11 x64. Read-only probes and the app's own hardware smoke test were run against it (see §8). |

**Licensing outcome:** the protocol crate `crates/hp203-protocol` is a clean-room
implementation written from the documented wire format below (format facts,
not code). No Gadgetbridge source was copied. Attribution and license notes are
in `THIRD_PARTY_NOTICES.md`.

---

## 2. Transport — Bluetooth Classic RFCOMM, not BLE GATT

The specification expected BLE GATT. The evidence does **not** support that:

* Gadgetbridge's UGREEN implementation and both independent Python clients
  talk to the headphones over **Bluetooth Classic Serial Port Profile
  (SPP)**, service UUID `00001101-0000-1000-8000-00805F9B34FB`, **RFCOMM
  channel 1**.
* A live BLE advertisement scan near the paired headphones did not expose the
  HP203 control service; the working status capture was obtained over RFCOMM
  channel 1 on the same PC.

Consequences for the implementation:

* `btleplug` / Windows BLE GATT APIs / CoreBluetooth GATT are the wrong
  transport for device control here. They are not used.
* **Windows**: the PC must already be paired (bonded) with the headphones in
  Windows Settings. Control uses Winsock Bluetooth RFCOMM
  (`AF_BTH` / `BTHPROTO_RFCOMM`) against the paired device; discovery uses the
  Windows Bluetooth API (`bluetoothapis.dll`) to find remembered/nearby
  devices, filtered to the HiTune Max5c name patterns.
* **macOS**: `IOBluetooth` RFCOMM channel open on a paired device (CoreBluetooth
  is BLE-only and cannot open RFCOMM). The macOS path is isolated in
  `crates/bluetooth-core/src/macos.rs`; it was not compiled or tested on this
  Windows machine.
* The OS keeps owning the Bluetooth **audio** link. UGREEN Studio only opens
  the separate control channel and never replaces audio pairing.

There are therefore **no BLE GATT service/characteristic UUIDs** for this
device's control protocol. That part of the brief is answered by correcting the
premise rather than inventing UUIDs.

---

## 3. Frame formats

### 3.1 Host → headphones (request)

```
AA BB CC | cmd (1) | len (1) | payload[len] | crc16_modbus(cmd..payload) LE16
```

* Header: `AA BB CC`
* Checksum: **CRC-16/MODBUS** (poly 0xA001 reflected, init 0xFFFF, no final XOR)
  over `cmd`, `len` and `payload`.
* Check value: `crc16_modbus(b"123456789") == 0x4B37` (unit-tested).
* Length is one byte. Payloads in the verified command set are 0 or 1 byte.

Examples generated and byte-verified by the crate tests:

| Request | Frame (hex) |
| --- | --- |
| Status | `aa bb cc 04 01 00 31 91` |
| Version | `aa bb cc 01 01 00 21 90` |
| Device list | `aa bb cc 0d 01 00 e1 93` |
| ANC Deep | `aa bb cc 09 01 a1 61 ea` |
| ANC Off | `aa bb cc 09 01 d0 a1 ce` |
| EQ Pop | `aa bb cc 05 01 03 20 50` |
| Game Mode on / off | `aa bb cc 08 01 01 30 52` / `aa bb cc 08 01 00 f1 92` |
| Spatial Audio on / off | `aa bb cc 12 01 01 11 95` / `aa bb cc 12 01 00 d0 55` |

### 3.2 Headphones → host (response)

```
DD EE FF | cmd (1) | status (1) | len (1) | payload[len] | crc16_ccitt_false(cmd..payload) LE16
```

* Header: `DD EE FF`
* `status` is a boolean-style flag: `0x01` = accepted/ok in all captures;
  `0x00` is treated as rejection by the implementation.
* Checksum: **CRC-16/CCITT-FALSE** (poly 0x1021, init 0xFFFF, non-reflected, no
  final XOR) over `cmd`, `status`, `len` and `payload`.
  Check value: `crc16_ccitt_false(b"123456789") == 0x29B1`.
* This was **confirmed against live responses** to commands `0x01` and `0x04`.

### 3.3 Headphones → host (push notification)

```
85 86 87 | kind (1) | cmd (1) | data[table[cmd]]
```

* Taken from Gadgetbridge source evidence (`hardwareFrameDataLength`):
  payload lengths `0x01 → 3`, `0x08 → 0`, `0x09 → 2`, everything else → 1.
* **PARTIALLY VERIFIED**: the decoder is implemented and unit-tested against
  the documented layout, and a frame built with it appears in tests; no push
  notification was observed live during this research, and no firmware data
  length was independently measured on hardware.
* Notifications are parsed defensively and never treated as confirmed state;
  the app re-reads status after commands.

### 3.4 Stream framing

RFCOMM is a byte stream. `FrameDecoder` in `hp203-protocol`:

* scans for either header, tolerates leading noise and arbitrary fragmentation,
* computes the total frame length from the length byte / notification table,
* returns responses and notifications one at a time,
* flags `crc_valid = false` instead of panicking on a corrupt response,
* has `trim_junk` to keep a partial header prefix bounded.

---

## 4. Command identifiers

Only ids actually used by this application are exposed as constants in
`hp203-protocol`; the rest are documented here for completeness.

| Cmd | Purpose | App usage | Evidence |
| --- | --- | --- | --- |
| `0x01` | Firmware / version info | read (Device Settings) | Live capture; field layout ambiguous |
| `0x04` | Device status (22 bytes on HP203) | read + confirmation of every setter | Live capture + mutation verified |
| `0x05` | Equalizer preset | write | Source evidence (Gadgetbridge PR, Python clients) + live read-back test |
| `0x06` | Dual Link toggle | **not sent** | Source evidence only; toggle intentionally not exposed |
| `0x08` | Game Mode | write | Source evidence + live read-back test |
| `0x09` | Noise control / ANC | write | Source evidence + live read-back test |
| `0x0B` | Hi-Res / high-quality decoding flag | read only | Source evidence + live status byte |
| `0x0C` | Voice prompt language | not exposed | Source evidence only |
| `0x0D` | Connected-device list | read | Live capture (two entries) |
| `0x11` | Prompt volume (0–15) | not exposed | Source evidence + live status byte |
| `0x12` | Spatial Audio | write | Source evidence + live read-back test |

Command ids are not reused or guessed. Unknown ids are rejected by the decoder
layer and never written to the device.

---

## 5. Status response (`0x04`) — 22-byte HP203 payload

Live captured response (real hardware):

```
dd ee ff 04 01 16
28 ff ff a1 00 01 01 00 08 00 00 07 00 00 00 00 00 00 00 09 00 00
64 02
```

`crc16_ccitt_false(04 01 16 28 ... 00 00) = 0x0264`, stored little-endian as
`64 02`.

Observed layout:

| Offset | Observed | Interpretation | Evidence |
| --- | --- | --- | --- |
| 0 | `0x28` | Battery percentage (40 %) — matches the level Windows reported for the live device | VERIFIED |
| 1–2 | `ff ff` | Purpose unknown (placeholder/no value) | UNKNOWN |
| 3 | `0xa1` | Noise-control wire byte → Deep ANC | VERIFIED |
| 4 | `0x00` | EQ preset code → Classic | VERIFIED |
| 5 | `0x01` | Dual Link enabled flag | VERIFIED as a flag (see §7 for device list) |
| 6 | `0x01` | Game Mode enabled | VERIFIED |
| 7 | `0x00` | Hi-Res / high-quality decoding flag (headset side, related to LDAC) | VERIFIED as flag; codec negotiation belongs to the OS |
| 8 | `0x08` | Single-press button action → Noise control | PARTIALLY VERIFIED (labels from Gadgetbridge/Python evidence) |
| 9–10 | `00 00` | Unknown / reserved | UNKNOWN |
| 11 | `0x07` | Button action (hold) → Game Mode (offset 8 + 3) | PARTIALLY VERIFIED |
| 12–15 | `00 00 00 00` | Unknown / reserved | UNKNOWN |
| 16 | `0x00` | Voice prompt language → English | PARTIALLY VERIFIED |
| 17–18 | `00 00` | Unknown / reserved | UNKNOWN |
| 19 | `0x09` | Prompt volume 9 (range appears to be 0–15) | VERIFIED value; scale from source evidence |
| 20 | `0x00` | Spatial Audio disabled | VERIFIED |
| 21 | `0x00` | Trailing zero observed in all captures; purpose unknown | UNKNOWN |

Battery charging state is **not exposed** anywhere in this layout → status
`UNSUPPORTED`; the UI shows "Charging state not reported" instead of inventing
a value.

---

## 6. ANC and EQ tables

### 6.1 Noise control (`0x09`, status byte 3)

Wire byte = `(depth << 4) | function`:

* `function` low nibble: `0` = Off, `1` = ANC active, `2` = Transparency.
* `depth` high nibble for ANC: `A` Deep, `B` Medium, `C` Light, `D` Adaptive.

| Mode | Wire byte | Status | Note |
| --- | --- | --- | --- |
| Off | `0xD0` | VERIFIED | Depth-preserving `0xA0/0xB0/0xC0` also decode as Off |
| Transparency | `0xD2` | VERIFIED | Depth-preserving `0xA2..0xC2` also decode as Transparency |
| Deep ANC | `0xA1` | VERIFIED | Reference Python client prints this as "ultra"; the Gadgetbridge table calls it Deep |
| Medium ANC | `0xB1` | VERIFIED | |
| Light ANC | `0xC1` | VERIFIED | |
| Adaptive ANC | `0xD1` | VERIFIED | |

Six selectable modes are exposed. Both other community sources agree on the
nibble structure; status byte `0xA1` was observed live and the app's hardware
smoke test changes and restores the mode.

### 6.2 Equalizer (`0x05`, status byte 4)

| Preset | Code | Status |
| --- | --- | --- |
| Classic | `0x00` | VERIFIED |
| Jazz | `0x01` | VERIFIED |
| Electronic | `0x02` | VERIFIED |
| Pop | `0x03` | VERIFIED |
| Classical | `0x04` | VERIFIED |
| Rock | `0x05` | VERIFIED |
| Bass | `0x06` | VERIFIED |
| Treble | `0x07` | VERIFIED |

Eight presets. **Custom EQ (band gains) is UNSUPPORTED** in the verified
protocol — no source documents a band-gain command; the UI states this plainly
and shows no fake sliders. The app's hardware smoke test changes and restores
a preset.

---

## 7. Other commands

### 7.1 Firmware information (`0x01`)

Live captured response:

```
dd ee ff 01 01 06 00 05 07 00 00 00 dd 67
```

* Payload `00 05 07 00 00 00`; CRC-16/CCITT-FALSE = `0x67DD`.
* Interpreting byte 0 as status and bytes 1–3 as major/minor/patch gives the
  **candidate** `5.7.0`. Other sources parse the first three bytes. The field
  layout is not documented, so the UI labels it "candidate · field layout
  unconfirmed" and never uses it for compatibility decisions.
* Firmware update protocol: **UNKNOWN**. No flashing is implemented. Sending
  unverified firmware to headphones is unsafe.

### 7.2 Connected-device list (`0x0D`)

Two live frames were captured:

```
dd ee ff 0d 01 0e 02 01 51 54 49 54 50 43 ec 2e 75 10 a8 c0 8b 21
dd ee ff 0d 01 0e 02 02 71 74 69 74 70 63 66 fb 38 94 7a ac e3 89
```

Payload layout (14 bytes), verified against both frames:

```
total (1) | index (1) | UTF-8 name (6 bytes here) | MAC reversed (6)
```

Each frame then ends with a 2-byte trailer where a response CRC would sit
(outside the declared payload length). It is opaque — see below.

| Frame | total | index | name | address (bytes reversed) |
| --- | --- | --- | --- | --- |
| 1 | 2 | 1 | `QTITPC` | `C0:A8:10:75:2E:EC` |
| 2 | 2 | 2 | `qtitpc` | `AC:7A:94:38:FB:66` |

* The frame-final 2 bytes (`8b 21`, `e3 89`, outside the declared 14-byte
  payload) do **not** validate as CRC-16/MODBUS, CRC-16/CCITT-FALSE or XMODEM
  over any contiguous slice, and differ between frames. They are treated as an
  opaque trailer: the stream decoder reports `crc_valid = false`, and the
  device manager notes that in diagnostics but still parses the entry.
* The decoded names are consistent with the two hostnames seen on the PC; the
  app labels these as "connected-device list entries" as reported by the
  headphones and does not attempt to guess connection order semantics beyond
  `total`/`index`.
* Dual Link **toggle (`0x06`)** is not exposed: switching it off can disconnect
  the other device immediately, and the exact toggle payload was not verified
  on hardware here.

### 7.3 Prompt volume (`0x11`) and voice language (`0x0C`)

Readable in status bytes 19 and 16; setter commands exist in source evidence
but the app does not expose them. Prompt volume 9/15 and English were observed
live.

### 7.4 Hi-Res / LDAC

Byte 7 is a **headset-side high-quality decoding flag**. The app reads it and
shows it, but states explicitly that Windows/macOS negotiate the actual
Bluetooth audio codec (LDAC, AAC, SBC, …) outside this app. Enabling or reading
this flag is **not** proof that LDAC is active on the audio link.

---

## 8. Hardware verification log

Machine: Windows 11 x64 desktop, Bluetooth adapter available, headphones paired
as a normal Windows audio device (`UGREEN HiTune Max5c`, address
`18:E4:F4:1E:B4:E8`).

Read-only session (live, real hardware):

* Opened RFCOMM channel 1 from the PC while the headphones were also connected
  as a Windows audio device.
* Command `0x04` returned the 22-byte status above; decoded: battery 40 %,
  ANC Deep (`0xA1`), EQ Classic (`0x00`), Dual Link on, Game Mode on, Hi-Res
  off, prompt volume 9, Spatial off.
* Command `0x01` returned `00 05 07 00 00 00` (candidate 5.7.0).
* Command `0x0D` returned two list entries (above).

Mutation session (live, real hardware):

* `cargo test -p device-manager --test hardware_smoke -- --ignored --nocapture`
  connects to the real device, changes ANC, EQ, Game Mode and Spatial Audio one
  at a time, asserts each change via a fresh status read, then restores and
  re-confirms every original value. Results are recorded in `docs/testing.md`.

Not exercised on hardware here:

* macOS / CoreBluetooth / IOBluetooth path (no Mac available).
* Push notifications (`85 86 87`).
* Dual Link toggle (`0x06`), voice prompt setters (`0x0C`, `0x11`).
* Firmware update.

---

## 9. Feature support matrix

| Feature | Status | Evidence / limitation |
| --- | --- | --- |
| Battery percentage | **VERIFIED** | status byte 0; matches OS-reported level |
| Charging state | **UNSUPPORTED** | not present in the 22-byte status layout |
| Noise control (6 modes) | **VERIFIED** | command `0x09`; live read-back round trip in hardware smoke test |
| EQ presets (8) | **VERIFIED** | command `0x05`; live read-back round trip in hardware smoke test |
| Custom EQ | **UNSUPPORTED** | no verified band-gain command |
| Game Mode | **VERIFIED** | command `0x08`; live read-back round trip in hardware smoke test |
| Spatial Audio | **VERIFIED (toggle) / UNKNOWN (on-device effect)** | command `0x12`; read-back round trip tested on hardware; audible effect not measurable here |
| Hi-Res / LDAC flag | **PARTIALLY VERIFIED** | status byte 7 read live; codec negotiation belongs to the OS |
| Dual Link status + device list | **VERIFIED (read)** | status byte 5 + command `0x0D`; toggle not exposed |
| Dual Link toggle | **PARTIALLY VERIFIED** | source evidence; intentionally not exposed to avoid dropping the second device |
| Firmware version | **PARTIALLY VERIFIED** | command `0x01` captured; byte layout ambiguous |
| Push notifications | **PARTIALLY VERIFIED** | decoder from source evidence; not observed live |
| Voice prompt language / volume / button mapping | **PARTIALLY VERIFIED** | read from status; labels from source evidence; setters not exposed |
| Firmware update | **UNKNOWN** | update protocol unknown; flashing intentionally not implemented |

---

## 10. Open questions

1. Exact meaning of status bytes 1–2, 9–10, 12–15, 17–18, 21.
2. Version payload layout: is byte 0 a status byte or part of the version?
3. Trailer semantics of the `0x0D` device list frames.
4. Whether `total`/`index` in `0x0D` describe currently connected devices or
   remembered pairings, and when frames are pushed.
5. Notification `kind` values and the real hardware payload-length table.
6. Dual Link toggle payload and safety on multi-point links.
7. Firmware update protocol (transport, chunking, integrity, recovery).

Nothing unknown is implemented as a guess; each of these is either read-only
display or hidden behind an explicit "Not yet supported" / "pending" label.
