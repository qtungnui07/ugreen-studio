//! Tauri command surface for UGREEN Studio.
//!
//! Every command that returns device state reads it from the manager's
//! snapshot, which is only updated from real responses (or from the simulator
//! flagged as such). No command fabricates a successful result.

use device_manager::DeviceManager;
mod custom_eq;
mod spectrum;
mod usb;
use shared_models::{
    AncMode, AppError, AppInfo, BatteryInfo, ConnectionStatus, DeviceInfo, DeviceSnapshot,
    DeviceState, DiscoveredDevice, DualLinkState, EqPreset, FeatureSupport,
};
use std::sync::Arc;
use tauri::{Emitter, Manager, State};

/// Name of the event that carries [`DeviceSnapshot`] to the frontend.
const SNAPSHOT_EVENT: &str = "device://snapshot";

#[tauri::command]
async fn bluetooth_audio() -> Result<Vec<(DiscoveredDevice, bool)>, String> {
    #[cfg(windows)]
    return tauri::async_runtime::spawn_blocking(bluetooth_core::discover_audio)
        .await.map_err(|e| e.to_string())?.map_err(|e| e.to_string());
    #[cfg(not(windows))]
    Err("Bluetooth discovery requires Windows".into())
}

#[tauri::command]
fn bluetooth_settings() -> Result<(), String> {
    #[cfg(windows)]
    return std::process::Command::new("explorer.exe").arg("ms-settings:bluetooth")
        .spawn().map(|_| ()).map_err(|e| e.to_string());
    #[cfg(not(windows))]
    Err("Open Bluetooth settings".into())
}

struct AppState {
    manager: Arc<DeviceManager>,
    info: AppInfo,
}

type CmdResult<T> = Result<T, AppError>;

/// Scan for paired/known HiTune Max5c devices over Bluetooth Classic.
/// `includeSimulator` appends the built-in simulator entry (flagged `mock`).
#[tauri::command]
async fn scan_devices(
    state: State<'_, AppState>,
    include_simulator: Option<bool>,
) -> CmdResult<Vec<DiscoveredDevice>> {
    let manager = state.manager.clone();
    let include = include_simulator.unwrap_or(false);
    tauri::async_runtime::spawn_blocking(move || manager.scan(include))
        .await
        .map_err(|err| AppError::new("task_failed", err.to_string()))?
}

#[tauri::command]
fn stop_scan(state: State<'_, AppState>) {
    state.manager.stop_scan();
}

/// Open the control channel, synchronize state, then report Connected.
#[tauri::command]
async fn connect_device(
    state: State<'_, AppState>,
    address: String,
    name: Option<String>,
) -> CmdResult<()> {
    let manager = state.manager.clone();
    tauri::async_runtime::spawn_blocking(move || manager.connect(&address, name))
        .await
        .map_err(|err| AppError::new("task_failed", err.to_string()))?
}

#[tauri::command]
async fn disconnect_device(state: State<'_, AppState>) -> CmdResult<()> {
    let manager = state.manager.clone();
    tauri::async_runtime::spawn_blocking(move || manager.disconnect())
        .await
        .map_err(|err| AppError::new("task_failed", err.to_string()))?
}

#[tauri::command]
fn get_snapshot(state: State<'_, AppState>) -> DeviceSnapshot {
    state.manager.snapshot()
}

#[tauri::command]
fn get_connection_state(state: State<'_, AppState>) -> ConnectionStatus {
    state.manager.snapshot().connection
}

#[tauri::command]
fn get_battery(state: State<'_, AppState>) -> Option<BatteryInfo> {
    state.manager.snapshot().state.map(|s| s.battery)
}

#[tauri::command]
fn get_device_info(state: State<'_, AppState>) -> Option<DeviceInfo> {
    state.manager.snapshot().device
}

#[tauri::command]
fn get_anc_state(state: State<'_, AppState>) -> Option<AncMode> {
    state.manager.snapshot().state.map(|s| s.anc_mode)
}

#[tauri::command]
fn get_eq_preset(state: State<'_, AppState>) -> Option<EqPreset> {
    state.manager.snapshot().state.map(|s| s.eq_preset)
}

#[tauri::command]
fn get_supported_features(state: State<'_, AppState>) -> Vec<FeatureSupport> {
    state.manager.snapshot().features
}

#[tauri::command]
fn get_dual_connection_state(state: State<'_, AppState>) -> Option<DualLinkState> {
    state.manager.snapshot().dual_link
}

/// Force a fresh status read from the headphones.
#[tauri::command]
async fn refresh_device(state: State<'_, AppState>) -> CmdResult<DeviceState> {
    let manager = state.manager.clone();
    tauri::async_runtime::spawn_blocking(move || manager.refresh())
        .await
        .map_err(|err| AppError::new("task_failed", err.to_string()))?
}

#[tauri::command]
async fn set_anc_mode(state: State<'_, AppState>, mode: AncMode) -> CmdResult<DeviceState> {
    let manager = state.manager.clone();
    tauri::async_runtime::spawn_blocking(move || manager.set_anc(mode))
        .await
        .map_err(|err| AppError::new("task_failed", err.to_string()))?
}

#[tauri::command]
async fn set_eq_preset(state: State<'_, AppState>, preset: EqPreset) -> CmdResult<DeviceState> {
    let manager = state.manager.clone();
    tauri::async_runtime::spawn_blocking(move || manager.set_eq(preset))
        .await
        .map_err(|err| AppError::new("task_failed", err.to_string()))?
}

#[tauri::command]
async fn set_game_mode(state: State<'_, AppState>, enabled: bool) -> CmdResult<DeviceState> {
    let manager = state.manager.clone();
    tauri::async_runtime::spawn_blocking(move || manager.set_game_mode(enabled))
        .await
        .map_err(|err| AppError::new("task_failed", err.to_string()))?
}

#[tauri::command]
async fn set_spatial_audio(state: State<'_, AppState>, enabled: bool) -> CmdResult<DeviceState> {
    let manager = state.manager.clone();
    tauri::async_runtime::spawn_blocking(move || manager.set_spatial_audio(enabled))
        .await
        .map_err(|err| AppError::new("task_failed", err.to_string()))?
}

#[tauri::command]
fn set_auto_reconnect(state: State<'_, AppState>, enabled: bool) -> ConnectionStatus {
    state.manager.set_auto_reconnect(enabled);
    state.manager.snapshot().connection
}

#[tauri::command]
fn get_app_info(state: State<'_, AppState>) -> AppInfo {
    state.info.clone()
}

/// Start the Tauri application.
#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let info = AppInfo {
        app_version: env!("CARGO_PKG_VERSION").to_string(),
        protocol_version: hp203_protocol::PROTOCOL_VERSION.to_string(),
        target_device: device_manager::MODEL_LABEL.to_string(),
        hardware_id: device_manager::HARDWARE_ID.to_string(),
        repository_url: option_env!("UGREEN_STUDIO_REPOSITORY_URL").map(str::to_string),
        license: "MIT".to_string(),
    };

    tauri::Builder::default()
        .setup(move |app| {
            let handle = app.handle().clone();
            let prefs_path = app
                .path()
                .app_config_dir()
                .ok()
                .map(|dir| dir.join("preferences.json"));
            let manager = DeviceManager::with_preferences(
                Arc::new(move |snapshot| {
                    let _ = handle.emit(SNAPSHOT_EVENT, snapshot);
                }),
                prefs_path,
            );
            app.manage(AppState { manager, info });
            Ok(())
        })
        .on_window_event(|window, event| {
            if let tauri::WindowEvent::Destroyed = event {
                window.app_handle().state::<AppState>().manager.shutdown();
            }
        })
        .invoke_handler(tauri::generate_handler![
            custom_eq::windows_eq,
            spectrum::output_bands,
            usb::max5c_usb,
            bluetooth_audio,
            bluetooth_settings,
            scan_devices,
            stop_scan,
            connect_device,
            disconnect_device,
            get_snapshot,
            get_connection_state,
            get_battery,
            get_device_info,
            get_anc_state,
            get_eq_preset,
            get_supported_features,
            get_dual_connection_state,
            refresh_device,
            set_anc_mode,
            set_eq_preset,
            set_game_mode,
            set_spatial_audio,
            set_auto_reconnect,
            get_app_info,
        ])
        .run(tauri::generate_context!())
        .expect("error while running UGREEN Studio");
}
