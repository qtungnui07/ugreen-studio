# Third-party notices and provenance

UGREEN Studio is an independent, unofficial project. It is not affiliated with,
endorsed by, or supported by UGREEN Group. "UGREEN" and "HiTune" are trademarks
of their owner and are used only to identify the hardware this software talks to.

## Reused code

**None.** All source code in this repository is original work released under
the MIT License (see `LICENSE`).

## Protocol research references (no code copied)

The wire format documented in `docs/protocol-research.md` was derived from
observed device traffic and by reading public protocol implementations. Those
projects were used as *evidence* for format facts only; no source code,
comments, identifiers or tables were copied from them. Their licenses are
recorded here for transparency:

| Project | License | How it was used |
| --- | --- | --- |
| [Gadgetbridge](https://github.com/Freeyourgadget/Gadgetbridge) (PR #6854 UGREEN HiTune Max5c support) | AGPL-3.0 | Read to cross-check transport (Bluetooth Classic SPP / RFCOMM channel 1), frame headers, command ids, status field offsets and ADC/ANC/EQ wire values. Because AGPL-3.0 is incompatible with this MIT project, the implementation in `crates/hp203-protocol` is an independent clean-room codec written from the documented wire behaviour; no Gadgetbridge code was copied. |
| [tzy3454u/ugreen-headphone-control](https://github.com/tzy3454u/ugreen-headphone-control) | See upstream repository | Read to cross-check the UG1 frame layout, CRC choice and setter payloads. |
| [andrewandneil/ugreen-headphone-control](https://github.com/andrewandneil/ugreen-headphone-control) | See upstream repository | Read to cross-check status field offsets, device-list framing and Windows RFCOMM notes. |

If you believe any code here is too close to a source you own, open an issue
and it will be rewritten or removed.

## Rust crates

| Crate | License |
| --- | --- |
| tauri, tauri-build, wry, tao | MIT / Apache-2.0 |
| serde, serde_json | MIT / Apache-2.0 |
| thiserror | MIT / Apache-2.0 |
| windows-sys, windows-link | MIT / Apache-2.0 |
| winreg | MIT |
| objc2, objc2-io-bluetooth, objc2-foundation, block2, dispatch2 (macOS target only) | MIT |

## npm packages

| Package | License |
| --- | --- |
| react, react-dom | MIT |
| vite, @vitejs/plugin-react | MIT |
| typescript, eslint, typescript-eslint | Apache-2.0 / BSD-2-Clause / MIT |
| tailwindcss, @tailwindcss/vite | MIT |
| lucide-react | ISC |
| three, @types/three | MIT |
| @fontsource/sora (Sora typeface, SIL Open Font License 1.1) | OFL-1.1 |
| clsx, tailwind-merge, class-variance-authority | MIT |
| @radix-ui/react-slot, @radix-ui/react-switch, @radix-ui/react-tooltip | MIT |
| @tauri-apps/api, @tauri-apps/cli | MIT / Apache-2.0 |

Run `cargo tree` / `npm ls` in your checkout for the exact dependency set and
versions resolved by `Cargo.lock` and `apps/desktop/package-lock.json`.
