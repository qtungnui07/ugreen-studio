/**
 * Typed wrappers around the Tauri command surface (`src-tauri/src/lib.rs`).
 * Nothing here invents state: every call returns what the backend confirmed.
 */
import { invoke } from "@tauri-apps/api/core";
import type {
  AncMode,
  AppError,
  AppInfo,
  BatteryInfo,
  ConnectionStatus,
  DeviceInfo,
  DeviceSnapshot,
  DeviceState,
  DiscoveredDevice,
  DualLinkState,
  EqPreset,
  FeatureSupport,
} from "./types";

/** True when running inside the Tauri webview (not a plain browser tab). */
export function isTauri(): boolean {
  return typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;
}

export function normalizeError(error: unknown): AppError {
  if (typeof error === "object" && error !== null) {
    const candidate = error as Partial<AppError>;
    if (typeof candidate.message === "string") {
      return {
        code: typeof candidate.code === "string" ? candidate.code : "error",
        message: candidate.message,
      };
    }
  }
  if (typeof error === "string") {
    return { code: "error", message: error };
  }
  return { code: "error", message: "An unexpected error occurred." };
}

function requireRuntime(): void {
  if (!isTauri()) {
    throw {
      code: "not_in_desktop_shell",
      message:
        "UGREEN Studio must run inside the Tauri desktop shell. Start it with `npm run tauri dev` rather than opening the Vite URL in a browser.",
    } satisfies AppError;
  }
}

async function call<T>(command: string, args?: Record<string, unknown>): Promise<T> {
  requireRuntime();
  return invoke<T>(command, args);
}

export const api = {
  scanDevices: (includeSimulator: boolean) =>
    call<DiscoveredDevice[]>("scan_devices", { includeSimulator }),
  stopScan: () => call<void>("stop_scan"),
  connectDevice: (address: string, name: string | null) =>
    call<void>("connect_device", { address, name }),
  disconnectDevice: () => call<void>("disconnect_device"),
  getSnapshot: () => call<DeviceSnapshot>("get_snapshot"),
  getConnectionState: () => call<ConnectionStatus>("get_connection_state"),
  getBattery: () => call<BatteryInfo | null>("get_battery"),
  getDeviceInfo: () => call<DeviceInfo | null>("get_device_info"),
  getAncState: () => call<AncMode | null>("get_anc_state"),
  getEqPreset: () => call<EqPreset | null>("get_eq_preset"),
  getSupportedFeatures: () => call<FeatureSupport[]>("get_supported_features"),
  getDualConnectionState: () => call<DualLinkState | null>("get_dual_connection_state"),
  refreshDevice: () => call<DeviceState>("refresh_device"),
  setAncMode: (mode: AncMode) => call<DeviceState>("set_anc_mode", { mode }),
  setEqPreset: (preset: EqPreset) => call<DeviceState>("set_eq_preset", { preset }),
  setGameMode: (enabled: boolean) => call<DeviceState>("set_game_mode", { enabled }),
  setSpatialAudio: (enabled: boolean) => call<DeviceState>("set_spatial_audio", { enabled }),
  setAutoReconnect: (enabled: boolean) =>
    call<ConnectionStatus>("set_auto_reconnect", { enabled }),
  getAppInfo: () => call<AppInfo>("get_app_info"),
};
