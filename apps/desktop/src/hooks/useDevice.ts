import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { listen, type UnlistenFn } from "@tauri-apps/api/event";
import { api, isTauri, normalizeError } from "@/lib/api";
import type {
  AncMode,
  AppError,
  AppInfo,
  DeviceSnapshot,
  DiscoveredDevice,
  EqPreset,
} from "@/lib/types";

const SNAPSHOT_EVENT = "device://snapshot";

/**
 * Single source of truth for the UI.
 *
 * Device state comes exclusively from the backend snapshot (initial fetch +
 * `device://snapshot` events). Actions never patch state optimistically; each
 * one is awaited and the confirmed snapshot is rendered when it arrives.
 */
export function useDevice() {
  const [snapshot, setSnapshot] = useState<DeviceSnapshot | null>(null);
  const [appInfo, setAppInfo] = useState<AppInfo | null>(null);
  const [devices, setDevices] = useState<DiscoveredDevice[]>([]);
  const [scanning, setScanning] = useState(false);
  const [scanned, setScanned] = useState(false);
  const [pending, setPending] = useState<string | null>(null);
  const [error, setError] = useState<AppError | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const pendingRef = useRef<string | null>(null);
  const startupChecked = useRef(false);
  const startupScan = useRef(false);

  useEffect(() => {
    let disposed = false;
    let unlisten: UnlistenFn | undefined;

    if (!isTauri()) {
      setError(normalizeError(null));
      setError({
        code: "not_in_desktop_shell",
        message:
          "UGREEN Studio must run inside the Tauri desktop shell. Start it with `npm run tauri dev` instead of opening this URL in a browser.",
      });
      return;
    }

    api
      .getSnapshot()
      .then((snap) => {
        if (!disposed) setSnapshot(snap);
      })
      .catch((e) => !disposed && setError(normalizeError(e)));

    api
      .getAppInfo()
      .then((info) => {
        if (!disposed) setAppInfo(info);
      })
      .catch(() => undefined);

    listen<DeviceSnapshot>(SNAPSHOT_EVENT, (event) => {
      if (!disposed) setSnapshot(event.payload);
    })
      .then((fn) => {
        if (disposed) fn();
        else unlisten = fn;
      })
      .catch((e) => !disposed && setError(normalizeError(e)));

    return () => {
      disposed = true;
      unlisten?.();
    };
  }, []);

  const run = useCallback(
    async (label: string, action: () => Promise<unknown>): Promise<boolean> => {
      if (pendingRef.current) return false;
      pendingRef.current = label;
      setPending(label);
      setError(null);
      try {
        await action();
        if (isTauri()) {
          const fresh = await api.getSnapshot();
          setSnapshot(fresh);
        }
        return true;
      } catch (e) {
        setError(normalizeError(e));
        return false;
      } finally {
        pendingRef.current = null;
        setPending(null);
      }
    },
    [],
  );

  const dismissError = useCallback(() => setError(null), []);
  const dismissNotice = useCallback(() => setNotice(null), []);

  const scan = useCallback(async (includeSimulator: boolean, startup = false) => {
    startupScan.current = startup;
    setScanning(true);
    setScanned(true);
    setError(null);
    setNotice(null);
    try {
      const found = await api.scanDevices(includeSimulator);
      setDevices(found);
      if (!startup && found.length === 0) {
        setNotice(
          "No HiTune Max5c found. Pair the headphones in Windows Bluetooth settings first, then scan again.",
        );
      }
      return found;
    } catch (e) {
      setDevices([]);
      setError(normalizeError(e));
      return [];
    } finally {
      setScanning(false);
    }
  }, []);

  const stopScan = useCallback(async () => {
    startupScan.current = false;
    try {
      await api.stopScan();
    } catch {
      // Stopping a scan is best-effort; the scan loop reports its own errors.
    }
  }, []);

  const connect = useCallback(
    async (address: string, name: string | null) => {
      startupScan.current = false;
      setNotice(null);
      const ok = await run("Connecting", () => api.connectDevice(address, name));
      if (ok) setNotice(null);
      return ok;
    },
    [run],
  );

  useEffect(() => {
    if (!snapshot) return;
    const { phase, autoReconnect } = snapshot.connection;
    const eligible = phase === "disconnected" && autoReconnect;
    if (!eligible) startupScan.current = false;
    if (startupChecked.current) return;
    startupChecked.current = true;
    if (!eligible || scanned || pendingRef.current) return;

    void scan(false, true).then((found) => {
      if (!startupScan.current) return;
      startupScan.current = false;
      const paired = found.filter((device) => device.paired && !device.mock);
      const [target] = paired;
      if (target && paired.length === 1) {
        void connect(target.address, target.name);
      } else if (paired.length > 1) {
        setNotice("Multiple paired headphones found. Choose one in Connect headphones.");
      }
    });
  }, [snapshot, scanned, scan, connect]);

  const disconnect = useCallback(async () => {
    startupScan.current = false;
    await run("Disconnecting", () => api.disconnectDevice());
  }, [run]);

  const refresh = useCallback(async () => {
    await run("Refreshing", () => api.refreshDevice());
  }, [run]);

  const setAnc = useCallback(
    async (mode: AncMode) => {
      await run("Noise control", () => api.setAncMode(mode));
    },
    [run],
  );

  const setEq = useCallback(
    async (preset: EqPreset) => {
      await run("Equalizer", () => api.setEqPreset(preset));
    },
    [run],
  );

  const setGameMode = useCallback(
    async (enabled: boolean) => {
      await run("Game Mode", () => api.setGameMode(enabled));
    },
    [run],
  );

  const setSpatialAudio = useCallback(
    async (enabled: boolean) => {
      await run("Spatial Audio", () => api.setSpatialAudio(enabled));
    },
    [run],
  );

  const setAutoReconnect = useCallback(
    async (enabled: boolean) => {
      if (!enabled) startupScan.current = false;
      await run("Reconnect preference", () => api.setAutoReconnect(enabled));
    },
    [run],
  );

  const connected = snapshot?.connection.phase === "connected";
  const mock = snapshot?.connection.mock ?? false;

  const canControl = useMemo(() => connected && pending === null, [connected, pending]);

  return {
    snapshot,
    appInfo,
    devices,
    scanning,
    scanned,
    pending,
    error,
    notice,
    connected,
    mock,
    canControl,
    scan,
    stopScan,
    connect,
    disconnect,
    refresh,
    setAnc,
    setEq,
    setGameMode,
    setSpatialAudio,
    setAutoReconnect,
    dismissError,
    dismissNotice,
  };
}

export type DeviceController = ReturnType<typeof useDevice>;
