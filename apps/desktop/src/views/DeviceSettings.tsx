import { Activity, Cpu, RefreshCw, RotateCcw, ShieldCheck } from "lucide-react";
import { Panel, PageHeader, Note, InfoRow, SkeletonLine } from "@/components/Panel";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { Hint } from "@/components/ui/tooltip";
import type { DeviceController } from "@/hooks/useDevice";
import { formatTime, hex } from "@/lib/utils";

export function DeviceSettings({ controller }: { controller: DeviceController }) {
  const { snapshot, connected, pending, refresh, setAutoReconnect, disconnect } = controller;
  const device = snapshot?.device ?? null;
  const state = snapshot?.state ?? null;
  const connection = snapshot?.connection;
  const diagnostics = snapshot?.diagnostics ?? [];
  const firmware = device?.firmwareVersion ?? null;
  const busy = pending !== null;

  return (
    <div>
      <PageHeader
        eyebrow="Device Settings"
        title="Device & diagnostics"
        description="Hardware identity, firmware information, reconnection preference and the diagnostic trace recorded by the backend."
        actions={
          <Button
            variant="outline"
            size="sm"
            onClick={() => void refresh()}
            disabled={!connected || busy}
            loading={pending === "Refreshing"}
          >
            {pending === "Refreshing" ? null : <RefreshCw className="h-3.5 w-3.5" />}
            Refresh
          </Button>
        }
      />

      {!snapshot ? (
        <Panel className="h-48">
          <SkeletonLine className="w-32" />
          <SkeletonLine className="mt-4 w-2/3" />
          <SkeletonLine className="mt-3 w-1/2" />
        </Panel>
      ) : (
        <div className="grid gap-4 xl:grid-cols-2">
          <Panel>
            <div className="mb-3 flex items-center gap-2">
              <Cpu className="h-4 w-4 text-accent" />
              <div className="eyebrow">Device information</div>
            </div>
            {device ? (
              <dl>
                <InfoRow label="Model">{device.model}</InfoRow>
                <InfoRow label="Hardware ID" mono>
                  {device.hardwareId}
                </InfoRow>
                <InfoRow label="Bluetooth address" mono>
                  {device.address}
                </InfoRow>
                <InfoRow label="Transport">{device.transport}</InfoRow>
                <InfoRow label="Control protocol" mono>
                  {device.protocolVersion}
                </InfoRow>
                <InfoRow label="Firmware version">
                  {firmware ? (
                    <span>
                      {firmware}{" "}
                      <span className="text-[11px] text-ink-faint">candidate · field layout unconfirmed</span>
                    </span>
                  ) : (
                    <span className="text-ink-faint">Not reported</span>
                  )}
                </InfoRow>
                <InfoRow label="Firmware raw payload" mono>
                  {hex(device.firmwareRaw)}
                </InfoRow>
                <InfoRow label="Connected since">
                  {device.connectedSinceMs !== null ? formatTime(device.connectedSinceMs) : "—"}
                </InfoRow>
              </dl>
            ) : (
              <Note tone="info">
                No device is connected. Connect the HiTune Max5c to read model, firmware and hardware information.
              </Note>
            )}
            {device?.mock ? (
              <Note tone="warn" className="mt-4">
                This session is the built-in protocol simulator. Information shown here does not come from real
                headphones.
              </Note>
            ) : null}
          </Panel>

          <div className="flex flex-col gap-4">
            <Panel>
              <div className="mb-3 flex items-center gap-2">
                <RotateCcw className="h-4 w-4 text-accent" />
                <div className="eyebrow">Reconnection preference</div>
              </div>
              <div className="flex items-start justify-between gap-4">
                <div>
                  <div className="text-[13px] font-medium text-ink">Reconnect automatically</div>
                  <p className="mt-1 max-w-md text-[12.5px] leading-relaxed text-ink-dim">
                    When an unexpected disconnect happens, retry the control channel with bounded exponential backoff
                    (1, 2, 4, 8, 16, 30 s) and re-read every setting once the link is restored.
                  </p>
                </div>
                <Switch
                  checked={connection?.autoReconnect ?? true}
                  disabled={pending === "Reconnect preference"}
                  onCheckedChange={(checked) => void setAutoReconnect(checked)}
                  aria-label="Reconnect automatically"
                />
              </div>
              <div className="mt-3 flex items-center gap-2 border-t border-line pt-3 text-[11.5px] text-ink-faint">
                <ShieldCheck className="h-3.5 w-3.5 text-accent/70" />
                Local app preference only — saved on this computer, never written to the headphones.
              </div>
              {connected ? (
                <div className="mt-3">
                  <Button variant="ghost" size="sm" onClick={() => void disconnect()} loading={pending === "Disconnecting"} disabled={busy}>
                    Disconnect control channel
                  </Button>
                </div>
              ) : null}
            </Panel>

            <Panel>
              <div className="mb-3 flex items-center gap-2">
                <Activity className="h-4 w-4 text-accent" />
                <div className="eyebrow">Raw status snapshot</div>
              </div>
              {state ? (
                <>
                  <div className="surface-inset break-all px-3.5 py-3 font-mono text-[11.5px] leading-relaxed text-ink-dim">
                    {hex(state.rawStatus)}
                  </div>
                  <div className="mt-3 grid grid-cols-2 gap-x-4 gap-y-1.5 text-[11.5px] text-ink-faint sm:grid-cols-3">
                    <span>battery · {state.battery.level !== null ? `${state.battery.level}%` : "—"}</span>
                    <span>anc_raw · 0x{state.ancRaw.toString(16).padStart(2, "0").toUpperCase()}</span>
                    <span>eq_raw · 0x{state.eqRaw.toString(16).padStart(2, "0").toUpperCase()}</span>
                    <span>voice · {state.voicePrompt || "—"}</span>
                    <span>prompt vol · {state.promptVolume}/15</span>
                    <span>hold btn · {state.buttonHold ?? "—"}</span>
                  </div>
                </>
              ) : (
                <div className="text-[12.5px] text-ink-faint">No status response has been decoded in this session.</div>
              )}
            </Panel>
          </div>

          <Panel className="xl:col-span-2">
            <div className="mb-3 flex items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <div className="eyebrow">Diagnostics</div>
                <Badge tone="neutral">{diagnostics.length} events</Badge>
              </div>
              <Hint label="Newest events are shown first. Only connection lifecycle and protocol notes are recorded; no Bluetooth keys, addresses of unrelated devices, or personal data.">
                <span className="text-[11.5px] text-ink-faint">Local session log</span>
              </Hint>
            </div>
            {diagnostics.length === 0 ? (
              <div className="text-[12.5px] text-ink-faint">No diagnostic events recorded yet.</div>
            ) : (
              <div className="max-h-[320px] overflow-y-auto rounded-[10px] border border-line bg-canvas">
                <table className="w-full border-collapse text-left">
                  <thead className="sticky top-0 bg-canvas/95 backdrop-blur">
                    <tr className="text-[10.5px] uppercase tracking-[0.1em] text-ink-faint">
                      <th className="w-[92px] px-3 py-2 font-medium">Time</th>
                      <th className="w-[64px] px-3 py-2 font-medium">Level</th>
                      <th className="px-3 py-2 font-medium">Message</th>
                    </tr>
                  </thead>
                  <tbody>
                    {[...diagnostics].reverse().map((event, index) => (
                      <tr key={`${event.timestampMs}-${index}`} className="border-t border-line/60 align-top">
                        <td className="whitespace-nowrap px-3 py-2 font-mono text-[11px] text-ink-faint">
                          {formatTime(event.timestampMs)}
                        </td>
                        <td className="px-3 py-2">
                          <span
                            className={
                              event.level === "error"
                                ? "text-[11px] font-medium text-danger"
                                : event.level === "warn"
                                  ? "text-[11px] font-medium text-warn"
                                  : "text-[11px] font-medium text-ink-faint"
                            }
                          >
                            {event.level}
                          </span>
                        </td>
                        <td className="px-3 py-2 text-[12px] leading-relaxed text-ink-dim">{event.message}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Panel>
        </div>
      )}
    </div>
  );
}
