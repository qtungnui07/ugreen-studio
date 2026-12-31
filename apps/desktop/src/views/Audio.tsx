import { useState } from "react";
import { AudioLines, Gamepad2, Info, Link2, Loader2, Radio, Smartphone, Waves } from "lucide-react";
import { Panel, PageHeader, Note, DisconnectedNotice } from "@/components/Panel";
import { Badge } from "@/components/ui/badge";
import { Switch } from "@/components/ui/switch";
import { Hint } from "@/components/ui/tooltip";
import type { DeviceController } from "@/hooks/useDevice";
import { FEATURE_STATUS_LABEL, FEATURE_STATUS_TONE } from "@/lib/labels";
import type { FeatureSupport } from "@/lib/types";
import { cn } from "@/lib/utils";

export function Audio({ controller }: { controller: DeviceController }) {
  const { snapshot, connected, canControl, setGameMode, setSpatialAudio } = controller;
  const [target, setTarget] = useState<"game" | "spatial" | null>(null);
  const state = snapshot?.state;
  const audio = state?.audio;
  const dualLink = snapshot?.dualLink;
  const features = snapshot?.features ?? [];

  const feature = (id: string): FeatureSupport | undefined => features.find((item) => item.id === id);

  const toggleGame = async (enabled: boolean) => {
    if (!canControl) return;
    setTarget("game");
    try {
      await setGameMode(enabled);
    } finally {
      setTarget(null);
    }
  };

  const toggleSpatial = async (enabled: boolean) => {
    if (!canControl) return;
    setTarget("spatial");
    try {
      await setSpatialAudio(enabled);
    } finally {
      setTarget(null);
    }
  };

  return (
    <div>
      <PageHeader
        eyebrow="Audio"
        title="Listening features"
        description="Game mode, spatial audio, Hi-Res decoding state and multipoint information as reported by the HP203."
      />

      {!connected ? <DisconnectedNotice /> : null}

      <div className="mt-4 grid gap-4 xl:grid-cols-2">
        {/* Game Mode */}
        <Panel className={cn(!connected && "opacity-70")}>
          <div className="flex items-start justify-between gap-4">
            <div className="flex items-start gap-3">
              <div className="grid h-10 w-10 shrink-0 place-items-center rounded-[11px] border border-line-strong bg-panel-2 text-ink-dim">
                <Gamepad2 className="h-[18px] w-[18px]" strokeWidth={1.8} />
              </div>
              <div>
                <div className="flex items-center gap-2">
                  <h2 className="text-[14px] font-semibold tracking-tight text-ink">Game Mode</h2>
                  <FeatureBadge feature={feature("game_mode")} />
                </div>
                <p className="mt-1 max-w-md text-[12.5px] leading-relaxed text-ink-dim">
                  Lowers audio latency for gaming and video. The toggle reflects the device-reported flag from status
                  byte 6 and is confirmed after every change.
                </p>
              </div>
            </div>
            <div className="flex shrink-0 items-center gap-2.5 pt-1">
              {target === "game" ? <Loader2 className="h-3.5 w-3.5 animate-spin text-info" /> : null}
              <Switch
                checked={audio?.gameMode ?? false}
                disabled={!canControl}
                onCheckedChange={(checked) => void toggleGame(checked)}
                aria-label="Game Mode"
              />
            </div>
          </div>
          <div className="mt-4 flex items-center justify-between border-t border-line pt-3 font-mono text-[11px] text-ink-faint">
            <span>status[6]</span>
            <span>{audio ? (audio.gameMode ? "0x01 · enabled" : "0x00 · disabled") : "not connected"}</span>
          </div>
        </Panel>

        {/* Spatial Audio */}
        <Panel className={cn(!connected && "opacity-70")}>
          <div className="flex items-start justify-between gap-4">
            <div className="flex items-start gap-3">
              <div className="grid h-10 w-10 shrink-0 place-items-center rounded-[11px] border border-line-strong bg-panel-2 text-ink-dim">
                <Waves className="h-[18px] w-[18px]" strokeWidth={1.8} />
              </div>
              <div>
                <div className="flex items-center gap-2">
                  <h2 className="text-[14px] font-semibold tracking-tight text-ink">Spatial Audio</h2>
                  <FeatureBadge feature={feature("spatial_audio")} />
                </div>
                <p className="mt-1 max-w-md text-[12.5px] leading-relaxed text-ink-dim">
                  Toggles the headphones&apos; spatial audio processing via command 0x12; state is read from status
                  byte 20. Implementation available — hardware verification pending.
                </p>
              </div>
            </div>
            <div className="flex shrink-0 items-center gap-2.5 pt-1">
              {target === "spatial" ? <Loader2 className="h-3.5 w-3.5 animate-spin text-info" /> : null}
              <Switch
                checked={audio?.spatialAudio ?? false}
                disabled={!canControl}
                onCheckedChange={(checked) => void toggleSpatial(checked)}
                aria-label="Spatial Audio"
              />
            </div>
          </div>
          <div className="mt-4 flex items-center justify-between border-t border-line pt-3 font-mono text-[11px] text-ink-faint">
            <span>status[20]</span>
            <span>{audio ? (audio.spatialAudio ? "0x01 · enabled" : "0x00 · disabled") : "not connected"}</span>
          </div>
        </Panel>

        {/* LDAC / Hi-Res */}
        <Panel className={cn("xl:col-span-2", !connected && "opacity-70")}>
          <div className="flex flex-col gap-4">
            <div className="flex items-start gap-3">
              <div className="grid h-10 w-10 shrink-0 place-items-center rounded-[11px] border border-line-strong bg-panel-2 text-ink-dim">
                <Radio className="h-[18px] w-[18px]" strokeWidth={1.8} />
              </div>
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="text-[14px] font-semibold tracking-tight text-ink">LDAC / Hi-Res</h2>
                  <FeatureBadge feature={feature("hi_res")} />
                </div>
                <p className="mt-1 max-w-3xl text-[12.5px] leading-relaxed text-ink-dim">
                  The headphones expose a Hi-Res high-quality decoding flag (status byte 7). Whether LDAC is actually
                  negotiated is decided by the operating system and the active Bluetooth codec, not by this app.
                </p>
              </div>
            </div>

            <div className="grid gap-3 md:grid-cols-[220px_1fr]">
              <div className="surface-inset flex flex-col justify-center px-4 py-3">
                <div className="text-[11px] font-medium tracking-wide text-ink-faint">Device high-quality flag</div>
                <div className="mt-1 flex items-baseline gap-2">
                  {audio ? (
                    <>
                      <span className={cn("text-[18px] font-semibold tracking-tight", audio.highQualityEnabled ? "text-accent" : "text-ink")}>
                        {audio.highQualityEnabled ? "Enabled" : "Disabled"}
                      </span>
                      <span className="font-mono text-[11px] text-ink-faint">status[7] = {audio.highQualityEnabled ? "0x01" : "0x00"}</span>
                    </>
                  ) : (
                    <span className="text-[18px] font-semibold tracking-tight text-ink-faint">—</span>
                  )}
                </div>
              </div>
              <Note tone="info">
                <strong className="font-medium text-ink">No LDAC claim is made here.</strong> This value only reflects the
                headset-side Hi-Res setting. Windows and macOS negotiate the audio codec separately; UGREEN Studio does
                not control the audio transport. Read-only in this build.
              </Note>
            </div>
          </div>
        </Panel>

        {/* Dual connection */}
        <Panel className={cn("xl:col-span-2", !connected && "opacity-70")}>
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="flex items-start gap-3">
              <div className="grid h-10 w-10 shrink-0 place-items-center rounded-[11px] border border-line-strong bg-panel-2 text-ink-dim">
                <Link2 className="h-[18px] w-[18px]" strokeWidth={1.8} />
              </div>
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="text-[14px] font-semibold tracking-tight text-ink">Dual Connection</h2>
                  <FeatureBadge feature={feature("dual_link")} />
                  {dualLink ? (
                    dualLink.enabled ? <Badge tone="accent">On</Badge> : <Badge tone="neutral">Off</Badge>
                  ) : null}
                </div>
                <p className="mt-1 max-w-2xl text-[12.5px] leading-relaxed text-ink-dim">
                  Multipoint status (status byte 5) and the connected device list (command 0x0D). The on/off toggle is
                  intentionally not exposed, so another connected device is never dropped unexpectedly.
                </p>
              </div>
            </div>
            <Hint label="Switching dual link off can disconnect the second device immediately; the verified protocol evidence does not justify exposing that from the desktop app.">
              <span className="inline-flex cursor-help items-center gap-1.5 text-[11.5px] text-ink-faint">
                <Info className="h-3.5 w-3.5" />
                Toggle not exposed
              </span>
            </Hint>
          </div>

          <div className="mt-4 border-t border-line pt-4">
            {dualLink && dualLink.devices.length > 0 ? (
              <ul className="grid gap-2 md:grid-cols-2">
                {dualLink.devices.map((device) => (
                  <li
                    key={`${device.index}-${device.address}`}
                    className="surface-inset flex items-center justify-between gap-3 px-3.5 py-2.5"
                  >
                    <div className="flex min-w-0 items-center gap-2.5">
                      <Smartphone className="h-4 w-4 shrink-0 text-ink-faint" />
                      <div className="min-w-0">
                        <div className="truncate text-[12.5px] font-medium text-ink">{device.name}</div>
                        <div className="font-mono text-[11px] text-ink-faint">{device.address}</div>
                      </div>
                    </div>
                    <span className="shrink-0 font-mono text-[10.5px] text-ink-faint">#{device.index}</span>
                  </li>
                ))}
              </ul>
            ) : (
              <div className="text-[12.5px] text-ink-faint">
                {connected
                  ? "No connected-device entries were decoded from the headphones. The device-list trailer does not validate as a CRC and is treated as opaque."
                  : "Connect to read the multipoint device list."}
              </div>
            )}
          </div>
        </Panel>
      </div>

      {snapshot && snapshot.features.length > 0 ? (
        <Panel className="mt-4">
          <div className="mb-3 flex items-center gap-2">
            <AudioLines className="h-4 w-4 text-accent" />
            <div className="eyebrow">Protocol evidence for these features</div>
          </div>
          <ul className="grid gap-2.5 md:grid-cols-2">
            {["game_mode", "spatial_audio", "hi_res", "dual_link"]
              .map((id) => feature(id))
              .filter((item): item is FeatureSupport => item !== undefined)
              .map((item) => (
                <li key={item.id} className="surface-inset px-3.5 py-3">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[12.5px] font-medium text-ink">{item.name}</span>
                    <Badge tone={FEATURE_STATUS_TONE[item.status]}>{FEATURE_STATUS_LABEL[item.status]}</Badge>
                  </div>
                  <p className="mt-1.5 text-[12px] leading-relaxed text-ink-dim">{item.detail}</p>
                </li>
              ))}
          </ul>
          {audio ? (
            <div className="mt-3 font-mono text-[10.5px] text-ink-faint">
              raw flags: game={audio.gameMode ? "1" : "0"} spatial={audio.spatialAudio ? "1" : "0"} hi-res=
              {audio.highQualityEnabled ? "1" : "0"} dual-link={audio.dualLinkEnabled ? "1" : "0"}
            </div>
          ) : null}
        </Panel>
      ) : null}
    </div>
  );
}

function FeatureBadge({ feature }: { feature: FeatureSupport | undefined }) {
  if (!feature) return <Badge tone="neutral">Unknown</Badge>;
  return <Badge tone={FEATURE_STATUS_TONE[feature.status]}>{FEATURE_STATUS_LABEL[feature.status]}</Badge>;
}
