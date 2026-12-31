# Contributing to UGREEN Studio

Thanks for helping improve the HiTune Max5c desktop companion.

## Ground rules

1. **Evidence over assumptions.** Never add a command, UUID, byte offset or
   feature toggle without evidence. Update
   [`docs/protocol-research.md`](docs/protocol-research.md) and label each claim
   VERIFIED / PARTIALLY VERIFIED / UNKNOWN / UNSUPPORTED.
2. **Hardware tests are opt-in.** Unit tests and the simulator must pass with no
   headphones attached. Live tests are `#[ignore]` and run only with
   `UGREEN_HARDWARE_ADDR` set.
3. **Do not copy GPL/AGPL code.** Gadgetbridge is AGPL-3.0. Use it as
   documentation only; implement independently.
4. **No fake UI.** Never render a successful toggle before the device confirms
   it, never fabricate battery or codec values.
5. **Keep the transport boundary clean.** Protocol logic lives in
   `crates/hp203-protocol`; platform Bluetooth lives in
   `crates/bluetooth-core`; connection/state logic lives in
   `crates/device-manager`; Tauri commands only adapt those to the frontend.

## Development flow

```powershell
# core crates (no hardware required)
cargo test --workspace
cargo clippy --workspace --all-targets

# frontend
cd apps\desktop
npm install
npm run typecheck
npm run lint
npm run tauri dev
```

For a device-free session, enable **Include simulator** in the device selector
and connect to *HiTune Max5c (simulator)*.

## Adding a command

1. Add its id and encoder to `crates/hp203-protocol` with unit tests covering
   the exact wire bytes and invalid input.
2. Add a confirmed-state setter in `crates/device-manager` that sends the
   command and re-reads `0x04` status before reporting success.
3. Expose a typed Tauri command only when steps 1–2 exist.
4. Document the command in `docs/protocol-commands.md` and update the feature
   matrix in `docs/protocol-research.md`.
5. If hardware was available, record the result in `docs/testing.md`.

## Commit style

Small, focused commits such as `protocol: add CRC-16/CCITT-FALSE response validation`
or `ui: show simulator badge in the top bar`.

## Licensing

By contributing you agree that your contribution is licensed under the MIT
License in [`LICENSE`](LICENSE).
