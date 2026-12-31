# Windows setup and build

Tested on Windows 11 x64 (build host). Windows 10 x64 1809 or newer is expected
to work (Bluetooth Classic RFCOMM over Winsock `AF_BTH`).

## Prerequisites

1. **Bluetooth adapter** with Classic Bluetooth (RFCOMM/SPP). BLE-only dongles
   cannot run this control protocol.
2. **Headphones paired in Windows**: Settings → Bluetooth & devices → Add
   device → pair your **UGREEN HiTune Max5c**. Windows keeps this audio pairing;
   UGREEN Studio only opens a separate control channel to the same device.
3. **Visual Studio Build Tools 2019/2022** with the *Desktop development with
   C++* workload and a Windows 10/11 SDK (needed by Rust and Tauri).
4. **Rust** stable MSVC toolchain (`rustup target list --installed` shows
   `x86_64-pc-windows-msvc`).
5. **Node.js 20 LTS or newer** with npm.
6. **Microsoft Edge WebView2 Runtime** (preinstalled on Windows 11 and current
   Windows 10).

Verify:

```powershell
rustc --version
cargo --version
node --version
npm --version
```

## Run in development

From the repository root:

```powershell
cd apps\desktop
npm install
npm run tauri dev
```

`npm run tauri dev` starts Vite on `http://localhost:1420` and the Tauri shell.
Opening that URL in a normal browser shows an explanatory error instead of fake
device data — the app requires the Tauri IPC bridge.

To work without headphones, open the device selector in the top bar, enable
**Include simulator**, scan and connect to *HiTune Max5c (simulator)*. Simulated
sessions are visibly marked "Simulator" everywhere.

## Build release binaries and installers

```powershell
.\scripts\build-windows.ps1
```

or manually:

```powershell
cd apps\desktop
npm install
npm run tauri build
```

Outputs (workspace target directory):

* `target\release\ugreen-studio.exe` — portable executable
* `target\release\bundle\nsis\UGREEN Studio_0.1.0_x64-setup.exe` — per-user NSIS installer
* `target\release\bundle\msi\UGREEN Studio_0.1.0_x64_en-US.msi` — MSI installer (if the WiX toolset was available during the build)

The NSIS installer is configured for `currentUser` install mode (no admin
rights required).

### Portable exe (no installer)

```powershell
cd apps\desktop
npm install
npm run tauri build -- --no-bundle
```

This produces only `target\release\ugreen-studio.exe`: one standalone file with
the frontend embedded (no side-by-side `dist` folder, no runtime DLLs from the
repo, no installer). Copy it anywhere and double-click it. It needs the Edge
WebView2 Runtime, preinstalled on Windows 11 and current Windows 10.

Preferences live in `%APPDATA%\app.ugreenstudio.desktop\preferences.json`, so
the exe itself stays self-contained and leaves nothing next to it.

### Continuous integration

`.github/workflows/build-windows-exe.yml` builds this portable exe on
`windows-latest` for every push to `main` and every `v*` tag:

1. `npm ci`, `npm run typecheck`, `npm run lint`
2. `cargo test --workspace --locked`
3. `npm run tauri build -- --no-bundle`
4. uploads `UGREEN-Studio-windows-x64-portable` as a workflow artifact and,
   on tags, attaches the exe to the GitHub release.

## Bluetooth troubleshooting

| Symptom | Check |
| --- | --- |
| Device not listed after scanning | Pair the headphones in Windows Settings first. Discovery filters for HiTune Max5c name variants; unrelated devices are never shown. |
| `not_paired` / connect fails | Remove and re-pair the headphones in Windows Settings. Make sure another phone is not holding the Classic SPP channel exclusively. |
| `adapter_unavailable` | Bluetooth is off or the adapter has no Classic radio. Turn Bluetooth on in Settings. |
| `connection_timeout` | Bring the headphones close, turn them on, and ensure they are not in a charging-only state. |
| Connect works but no state appears | The app requires a full status response before showing Connected. Open **Device Settings → Diagnostics** for the exact error. |
| Controls enabled but toggles revert | Expected when the headphones reject or do not reflect the change; the app shows the confirmed state and an error banner. |

> Audio playback stays in Windows. If audio is routed to a different output,
> change it in Windows Sound settings — UGREEN Studio never touches the audio
> transport.
