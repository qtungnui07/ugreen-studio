# Command reference (UG1 protocol, HP203)

This file is the quick reference used while implementing `crates/hp203-protocol`.
The full evidence discussion lives in [protocol-research.md](protocol-research.md).

## Transport

* Bluetooth Classic SPP, RFCOMM channel **1**
* Service UUID `00001101-0000-1000-8000-00805F9B34FB`
* Not BLE GATT. No GATT service or characteristic UUIDs exist for this control protocol.

## Request

`AA BB CC | cmd | len | payload[len] | crc16_modbus(cmd..payload) LE`

* CRC-16/MODBUS: reflected poly `0xA001`, init `0xFFFF`, xorout `0`.
* Test vector: `crc16_modbus("123456789") = 0x4B37`.

## Response

`DD EE FF | cmd | status | len | payload[len] | crc16_ccitt_false(cmd..payload) LE`

* CRC-16/CCITT-FALSE: poly `0x1021`, init `0xFFFF`, xorout `0`.
* Test vector: `crc16_ccitt_false("123456789") = 0x29B1`.
* `status = 0x01` means accepted in all observations; `0x00` is treated as rejected.

## Notification (source evidence only)

`85 86 87 | kind | cmd | data[table[cmd]]`

| cmd | data length |
| --- | --- |
| `0x01` | 3 |
| `0x08` | 0 |
| `0x09` | 2 |
| other | 1 |

No checksum was observed. Not seen live yet.

## Commands

### `0x04` — read status

Request: `aa bb cc 04 01 00 31 91`

Response payload, 22 bytes (live capture):

```
offset: 00 01 02 03 04 05 06 07 08 09 10 11 12 13 14 15 16 17 18 19 20 21
value:  28 ff ff a1 00 01 01 00 08 00 00 07 00 00 00 00 00 00 00 09 00 00
```

| Field | Offset | Meaning |
| --- | --- | --- |
| battery | 0 | percent 0–100 (`0x28` = 40 %) |
| anc | 3 | wire byte, see below |
| eq | 4 | code 0–7, see below |
| dual link | 5 | `0x01` enabled |
| game mode | 6 | `0x01` enabled |
| hi-res flag | 7 | headset-side high-quality decoding flag |
| button (single) | 8 | `0x00` none, `0x07` Game mode, `0x08` Noise control, `0x0B` Spatial audio |
| button (hold) | 11 | same labels (offset 8 + 3) |
| voice prompt | 16 | `0x00` English, `0x01` Chinese, `0x02` Voice tones |
| prompt volume | 19 | observed 9; source range 0–15 |
| spatial audio | 20 | `0x01` enabled |
| reserved | 1–2, 9–10, 12–15, 17–18, 21 | unknown; kept in raw snapshot |

Charging state is not present.

### `0x09` — set noise control

Payload: one wire byte.

| Mode | Byte |
| --- | --- |
| Deep | `0xA1` |
| Medium | `0xB1` |
| Light | `0xC1` |
| Adaptive | `0xD1` |
| Off | `0xD0` |
| Transparency | `0xD2` |

High nibble = depth (`A`–`D`), low nibble = function (`0` off, `1` ANC, `2`
transparency). Reading accepts depth-preserving `0xA0..0xD0` / `0xA2..0xD2` as
Off / Transparency too. Unknown values become `AncMode::Unknown`; they are
never mapped to the closest mode.

Confirmation: after the response to `0x09`, the app reads `0x04` and only
reports the mode the headphones now report.

### `0x05` — set equalizer preset

Payload: one code byte.

| Preset | Code |
| --- | --- |
| Classic | `0x00` |
| Jazz | `0x01` |
| Electronic | `0x02` |
| Pop | `0x03` |
| Classical | `0x04` |
| Rock | `0x05` |
| Bass | `0x06` |
| Treble | `0x07` |

Any other code decodes to `EqPreset::Unknown`. No custom EQ command exists.

### `0x08` — game mode

Payload: `0x00` off, `0x01` on. Confirmed with `0x04` (byte 6).

### `0x12` — spatial audio

Payload: `0x00` off, `0x01` on. Confirmed with `0x04` (byte 20).

### `0x01` — firmware / version

Request: `aa bb cc 01 01 00 21 90`
Captured response: `dd ee ff 01 01 06 00 05 07 00 00 00 dd 67`
Payload `00 05 07 00 00 00` → candidate `5.7.0` (layout unconfirmed; shown as
candidate).

### `0x0D` — connected-device list

Request: `aa bb cc 0d 01 00 e1 93`
Payload (14 bytes), followed by a 2-byte opaque frame trailer where a CRC
would normally sit (the trailer is NOT a valid CRC):

```
payload: 02 | 01 | 51 54 49 54 50 43 | ec 2e 75 10 a8 c0   | frame trailer: 8b 21
total   index  "QTITPC"          MAC reversed           opaque, not CRC-valid
```

Decoded: entry 1/2, name `QTITPC`, address `C0:A8:10:75:2E:EC`.
Second captured frame: entry 2/2, name `qtitpc`, address `AC:7A:94:38:FB:66`.
The frame-final 2-byte trailer does not validate as a CRC; the decoder flags
`crc_valid = false`, the manager logs a diagnostic note, and the entry is still
parsed from the payload.

### Not exposed / not implemented

| Cmd | Purpose | Why not exposed |
| --- | --- | --- |
| `0x06` | Dual Link toggle | Can drop the second connected device; payload not hardware-verified |
| `0x0B` | Hi-Res write | OS owns codec negotiation; only the read flag is shown |
| `0x0C` | Prompt language | Not part of required feature set; source-evidence only |
| `0x11` | Prompt volume | Not part of required feature set; source-evidence only |
| — | Custom EQ | No verified command |
| — | Firmware update | Protocol unknown; never send unverified firmware |

## Reference frame implementations

`crates/hp203-protocol` encodes/decodes every frame in this document and is
covered by unit tests using the captured frames above. `crates/bluetooth-core`
contains a protocol simulator (`MockTransport`) that answers the same frames so
the full app can be exercised without headphones; the simulator is always
labelled as a simulator in the UI.
