/**
 * TypeScript mirror of `crates/shared-models/src/lib.rs`.
 * Every struct is serialized as camelCase by the Rust backend.
 */

export type AncMode =
  | "off"
  | "transparency"
  | "adaptive"
  | "deep"
  | "medium"
  | "light"
  | "unknown";

export type EqPreset =
  | "classic"
  | "pop"
  | "bass"
  | "jazz"
  | "electronic"
  | "rock"
  | "treble"
  | "classical"
  | "unknown";

export type ConnectionPhase =
  | "disconnected"
  | "connecting"
  | "connected"
  | "reconnecting"
  | "error";

export type FeatureStatus =
  | "verified"
  | "partiallyVerified"
  | "unknown"
  | "unsupported";

export interface DiscoveredDevice {
  address: string;
  name: string;
  rssi: number | null;
  paired: boolean;
  mock: boolean;
}

export interface BatteryInfo {
  level: number | null;
  charging: boolean | null;
  chargingSupported: boolean;
}

export interface DeviceInfo {
  model: string;
  hardwareId: string;
  address: string;
  firmwareVersion: string | null;
  firmwareRaw: number[];
  protocolVersion: string;
  transport: string;
  mock: boolean;
  connectedSinceMs: number | null;
}

export interface AudioSettings {
  gameMode: boolean;
  spatialAudio: boolean;
  highQualityEnabled: boolean;
  dualLinkEnabled: boolean;
}

export interface DeviceState {
  battery: BatteryInfo;
  ancMode: AncMode;
  ancRaw: number;
  eqPreset: EqPreset;
  eqRaw: number;
  audio: AudioSettings;
  rawStatus: number[];
  voicePrompt: string;
  promptVolume: number;
  buttonSingle: string | null;
  buttonHold: string | null;
}

export interface ConnectionStatus {
  phase: ConnectionPhase;
  address: string | null;
  name: string | null;
  mock: boolean;
  lastError: string | null;
  reconnectAttempt: number;
  autoReconnect: boolean;
}

export interface DualLinkDevice {
  index: number;
  name: string;
  address: string;
}

export interface DualLinkState {
  enabled: boolean;
  devices: DualLinkDevice[];
}

export interface FeatureSupport {
  id: string;
  name: string;
  status: FeatureStatus;
  detail: string;
  controlExposed: boolean;
}

export interface DiagnosticEvent {
  timestampMs: number;
  level: "info" | "warn" | "error" | string;
  message: string;
}

export interface DeviceSnapshot {
  connection: ConnectionStatus;
  device: DeviceInfo | null;
  state: DeviceState | null;
  dualLink: DualLinkState | null;
  features: FeatureSupport[];
  diagnostics: DiagnosticEvent[];
}

export interface AppError {
  code: string;
  message: string;
}

export interface AppInfo {
  appVersion: string;
  protocolVersion: string;
  targetDevice: string;
  hardwareId: string;
  repositoryUrl: string | null;
  license: string;
}

export const MOCK_ADDRESS = "MOCK:HP203:DEMO";

/** The six selectable ANC modes in the order shown in the UI. */
export const ANC_MODES: readonly Exclude<AncMode, "unknown">[] = [
  "off",
  "transparency",
  "adaptive",
  "deep",
  "medium",
  "light",
];

/** The eight verified EQ presets. */
export const EQ_PRESETS: readonly Exclude<EqPreset, "unknown">[] = [
  "classic",
  "pop",
  "bass",
  "jazz",
  "electronic",
  "rock",
  "treble",
  "classical",
];
