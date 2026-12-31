# Test fixtures

`hp203_captures.json` holds frames captured from a real UGREEN HiTune Max5c
(HP203) over Bluetooth Classic RFCOMM channel 1 on Windows 11 x64.

The protocol crate loads this file in
`crates/hp203-protocol/tests/captured_fixtures.rs` to verify that the codec
reproduces every captured request and parses every captured response exactly.

These fixtures are simulated regression data — they do not require headphones
to run. See `docs/testing.md` for the separate live hardware test.
