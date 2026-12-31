import { useEffect } from "react";
import { Bluetooth, Check, Loader2, PlugZap, Search, Unplug, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Switch } from "@/components/ui/switch";
import { Note } from "@/components/Panel";
import type { DeviceController } from "@/hooks/useDevice";
import type { DiscoveredDevice } from "@/lib/types";
import { cn } from "@/lib/utils";

/**
 * Device selector modal: Bluetooth Classic discovery, pairing status and
 * connect/disconnect. Bluetooth audio pairing itself stays with the OS.
 */
export function ConnectPanel({
  open,
  onClose,
  controller,
  includeSimulator,
  onIncludeSimulatorChange,
}: {
  open: boolean;
  onClose: () => void;
  controller: DeviceController;
  includeSimulator: boolean;
  onIncludeSimulatorChange: (value: boolean) => void;
}) {
  const { devices, scanning, scanned, scan, stopScan, connect, disconnect, connected, pending, snapshot } = controller;
  const connection = snapshot?.connection;

  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  useEffect(() => {
    if (!open) return;
    void scan(includeSimulator);
    // Re-scan only when the panel opens or the simulator filter changes.
  }, [open, includeSimulator, scan]);

  if (!open) return null;

  const busy = pending !== null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center bg-black/45 px-4 pt-[9vh] backdrop-blur-[3px]"
      role="dialog"
      aria-modal="true"
      aria-label="Select Bluetooth device"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div className="surface rise w-full max-w-[560px] overflow-hidden shadow-[0_32px_90px_-24px_rgba(0,0,0,0.9)]">
        <div className="flex items-start justify-between gap-4 border-b border-line px-5 py-4">
          <div>
            <div className="flex items-center gap-2">
              <Bluetooth className="h-4 w-4 text-accent" />
              <h2 className="text-[15px] font-semibold text-ink">Select headphones</h2>
            </div>
            <p className="mt-1 text-[12.5px] text-ink-dim">
              Control uses Bluetooth Classic RFCOMM channel 1. Keep the headphones paired in your OS as an audio device.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="focus-ring grid h-8 w-8 place-items-center rounded-lg text-ink-faint transition-colors hover:bg-ink/[0.06] hover:text-ink"
            aria-label="Close device selector"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex items-center justify-between gap-3 border-b border-line px-5 py-3">
          <label className="flex cursor-pointer items-center gap-2.5 text-[12.5px] text-ink-dim">
            <Switch
              checked={includeSimulator}
              onCheckedChange={onIncludeSimulatorChange}
              aria-label="Include protocol simulator"
            />
            Include simulator (development mode)
          </label>
          <Button
            variant="secondary"
            size="sm"
            onClick={() => void (scanning ? stopScan() : scan(includeSimulator))}
            disabled={busy}
          >
            {scanning ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Search className="h-3.5 w-3.5" />}
            {scanning ? "Scanning…" : "Scan again"}
          </Button>
        </div>

        <div className="max-h-[340px] overflow-y-auto px-3 py-3">
          {connected && connection ? (
            <div className="mb-3 flex items-center justify-between gap-3 rounded-[10px] border border-accent/25 bg-accent/[0.05] px-3.5 py-3">
              <div className="min-w-0">
                <div className="flex items-center gap-2 text-[13px] font-medium text-ink">
                  <Check className="h-3.5 w-3.5 text-accent" />
                  <span className="truncate">{connection.name ?? "HiTune Max5c"}</span>
                  {connection.mock ? <Badge tone="warn">Simulator</Badge> : <Badge tone="accent">Connected</Badge>}
                </div>
                <div className="mt-0.5 truncate font-mono text-[11px] text-ink-faint">
                  {connection.address ?? "—"}
                </div>
              </div>
              <Button variant="danger" size="sm" onClick={() => void disconnect()} loading={pending === "Disconnecting"} disabled={busy}>
                <Unplug className="h-3.5 w-3.5" />
                Disconnect
              </Button>
            </div>
          ) : null}

          {scanning && devices.length === 0 ? (
            <div className="flex flex-col items-center gap-2 py-10 text-ink-faint">
              <Loader2 className="h-5 w-5 animate-spin text-accent" />
              <span className="text-[12.5px]">Looking for paired and nearby HiTune Max5c devices…</span>
            </div>
          ) : null}

          {!scanning && devices.length === 0 ? (
            <div className="px-2 py-6">
              <Note tone="info">
                {scanned
                  ? "No HiTune Max5c device was found. Pair the headphones in your system Bluetooth settings first (the audio connection), then scan again. The simulator stays available for development."
                  : "Press Scan to look for paired HiTune Max5c headphones."}
              </Note>
            </div>
          ) : null}

          <ul className="flex flex-col gap-1.5">
            {devices.map((device) => (
              <DeviceRow
                key={device.address}
                device={device}
                active={connected && connection?.address === device.address}
                disabled={busy}
                connecting={pending === "Connecting"}
                onConnect={() => void connect(device.address, device.name)}
              />
            ))}
          </ul>
        </div>

        <div className="border-t border-line px-5 py-3 text-[11.5px] leading-relaxed text-ink-faint">
          Bluetooth audio playback is handled entirely by Windows / macOS. UGREEN Studio only opens the separate control
          channel and never replaces or reconfigures your audio connection.
        </div>
      </div>
    </div>
  );
}

function DeviceRow({
  device,
  active,
  disabled,
  connecting,
  onConnect,
}: {
  device: DiscoveredDevice;
  active: boolean;
  disabled: boolean;
  connecting: boolean;
  onConnect: () => void;
}) {
  return (
    <li
      className={cn(
        "flex items-center justify-between gap-3 rounded-[10px] border px-3.5 py-3 transition-colors",
        active ? "border-accent/30 bg-accent/[0.05]" : "border-line bg-panel-2/60 hover:border-line-strong",
      )}
    >
      <div className="flex min-w-0 items-center gap-3">
        <div className="grid h-9 w-9 shrink-0 place-items-center rounded-lg border border-line-strong bg-panel-3 text-ink-dim">
          <Bluetooth className="h-4 w-4" />
        </div>
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <span className="truncate text-[13px] font-medium text-ink">{device.name}</span>
            {device.mock ? <Badge tone="warn">Simulator</Badge> : null}
            {device.paired ? <Badge tone="neutral">Paired</Badge> : <Badge tone="neutral">Nearby</Badge>}
          </div>
          <div className="mt-0.5 flex items-center gap-2 font-mono text-[11px] text-ink-faint">
            <span className="truncate">{device.address}</span>
            {device.rssi !== null ? <span className="text-ink-faint/80">· {device.rssi} dBm</span> : null}
          </div>
        </div>
      </div>
      <Button
        variant={active ? "outline" : "secondary"}
        size="sm"
        disabled={disabled || active}
        loading={connecting && !active && !disabled}
        onClick={onConnect}
      >
        <PlugZap className="h-3.5 w-3.5" />
        {active ? "Active" : "Connect"}
      </Button>
    </li>
  );
}
