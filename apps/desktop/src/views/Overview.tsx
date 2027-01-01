import { type ReactNode } from "react";
import { Bluetooth, Loader2, AudioLines, Orbit, SlidersHorizontal, Waves } from "lucide-react";
import { Headphone3D } from "@/components/Headphone3D";
import { Switch } from "@/components/ui/switch";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Hint } from "@/components/ui/tooltip";
import type { DeviceController } from "@/hooks/useDevice";
import { ANC_META, EQ_META } from "@/lib/labels";
import { EQ_PRESETS, type AncMode } from "@/lib/types";
import { cn, hexByte } from "@/lib/utils";

/** Noise-control order in the quick dock: adaptive first, Off last. */
const QUICK_ANC_MODES: readonly Exclude<AncMode, "unknown">[] = [
  "adaptive",
  "deep",
  "medium",
  "light",
  "transparency",
  "off",
];

/**
 * Studio overview: a rotatable 3D headphone stage with a frosted dock of quick
 * controls. Every chip is wired to the real backend; nothing is optimistic —
 * the pressed chip only moves after the headphones confirm the new state.
 */
export function Overview({
  usbOutput, openEq, profile,
  controller,
  onOpenConnect,
}: {
  controller: DeviceController;
  profile: import("@/lib/models").Profile;
  usbOutput: string | null | undefined;
  openEq: () => void;
  onOpenConnect: () => void;
}) {
  const { snapshot, connected, mock, pending, canControl, setAnc, setEq, setGameMode, setSpatialAudio } = controller;
  const state = snapshot?.state ?? null;
  const phase = snapshot?.connection.phase ?? "disconnected";
  const phaseBusy = phase === "connecting" || phase === "reconnecting";

  const noise = connected ? (state?.ancMode ?? null) : null;
  const eq = connected ? (state?.eqPreset ?? null) : null;
  const gameMode = connected && Boolean(state?.audio.gameMode);
  const spatialAudio = connected && Boolean(state?.audio.spatialAudio);

  const busyNoise = pending === "Noise control";
  const busyEq = pending === "Equalizer";
  const busyModes = pending === "Game Mode" || pending === "Spatial Audio";

  return (
    <div className="flex flex-1 flex-col gap-3 lg:flex-row lg:gap-4">
      <div className="studio-stage rise relative flex min-w-0 flex-1 flex-col overflow-hidden">
        <StudioHeader controller={controller} />
        <Headphone3D profile={profile}
          className="min-h-[300px]"
          noise={noise}
          eq={eq}
          gameMode={gameMode}
          spatialAudio={spatialAudio}
        />

        {!connected && !usbOutput ? (
          <div className="relative flex justify-center pb-5">
              <Button variant="primary" className="pair-button" onClick={onOpenConnect} disabled={phaseBusy}>
                <Bluetooth className="h-4 w-4" />
                {phaseBusy || controller.pending === "Connecting" ? "Connecting…" : controller.scanning ? "Searching…" : "Connect headphones"}
              </Button>
          </div>
        ) : null}
      </div>

      <div className="grid gap-3 md:grid-cols-[1.3fr_1.3fr_1fr] lg:w-[clamp(340px,30vw,420px)] lg:shrink-0 lg:grid-cols-1 lg:content-start">
        {usbOutput && !connected ? <>
          <DockCard title="USB audio" busy={false}>
            <p className="text-sm font-semibold text-accent">HiTune Max5c ? USB-C</p>
            <p className="mt-4 text-xs text-ink-faint">Windows default output</p>
            <p className="mt-1 break-words font-semibold">{usbOutput}</p>
            <p className="mt-3 text-xs leading-relaxed text-ink-dim">The visualizer follows the Windows default output. Select Speakers (UGREEN HiTune Max5c) in Sound settings to listen over USB.</p>
          </DockCard>
          <DockCard title="Equalizer" busy={false}>
            <p className="mb-4 text-xs leading-relaxed text-ink-dim">Preview a local file with ten EQ bands and save your USB presets.</p>
            <Button variant="primary" onClick={openEq}>Open custom EQ</Button>
          </DockCard>
          <DockCard title="Bluetooth controls" busy={phaseBusy}>
            <p className="mb-4 text-xs leading-relaxed text-ink-dim">Automatic Bluetooth retries are paused. Battery, ANC, presets and modes require a Bluetooth control link.</p>
            <Button variant="secondary" disabled={phaseBusy} onClick={onOpenConnect}><Bluetooth size={16} /> Connect manually</Button>
          </DockCard>
        </> : <>
        <DockCard title="Noise control" busy={busyNoise}>
          <div className="grid grid-cols-3 gap-1.5">
            {QUICK_ANC_MODES.map((mode) => (
              <DockOption
                key={mode}
                pressed={noise === mode}
                disabled={!canControl}
                onClick={() => void setAnc(mode)}
              >
                {ANC_META[mode].short}
              </DockOption>
            ))}
          </div>
          {connected && state?.ancMode === "unknown" ? (
            <p className="mt-2 text-[11px] leading-relaxed text-ink-faint">
              The headphones reported an unrecognized noise-control byte ({hexByte(state.ancRaw)}). No mode is marked
              active.
            </p>
          ) : null}
        </DockCard>

        <DockCard title="Equalizer" busy={busyEq}>
          <div className="grid grid-cols-2 gap-1.5">
            {EQ_PRESETS.map((preset) => (
              <DockOption
                key={preset}
                pressed={eq === preset}
                disabled={!canControl}
                onClick={() => void setEq(preset)}
              >
                {EQ_META[preset].label}
              </DockOption>
            ))}
          </div>
          {connected && state?.eqPreset === "unknown" ? (
            <p className="mt-2 text-[11px] leading-relaxed text-ink-faint">
              The headphones reported an EQ code outside the verified table ({hexByte(state.eqRaw)}). No preset is marked
              active.
            </p>
          ) : null}
        </DockCard>

        <DockCard title="Modes" busy={busyModes}>
          <div className="grid gap-2">
            <label className="mode-row">
              <AudioLines size={18} /> Game mode
              <Switch aria-label="Game mode" disabled={!canControl || !state} checked={gameMode} onCheckedChange={value => void setGameMode(value)} />
            </label>
            <label className="mode-row">
              <Orbit size={18} /> Spatial audio
              <Switch aria-label="Spatial audio" disabled={!canControl || !state} checked={spatialAudio} onCheckedChange={value => void setSpatialAudio(value)} />
            </label>
          </div>
          {connected && state ? (
            <p className="mt-2 text-[11px] leading-relaxed text-ink-faint">
              {mock ? "Simulator — values are not from real hardware." : "Each change is confirmed by reading the status back."}
            </p>
          ) : null}
        </DockCard>
        </>}
      </div>
    </div>
  );
}

function StudioHeader({ controller }: { controller: DeviceController }) {
  const { snapshot, connected, mock } = controller;
  const device = snapshot?.device ?? null;
  const state = snapshot?.state ?? null;
  const battery = state?.battery.level ?? null;
  const firmware = device?.firmwareVersion ?? null;
  const model = shortModel(device?.model);

  return (
    <header className="pointer-events-none relative z-10 flex flex-wrap items-start justify-between gap-4 px-6 pt-5">
      <div className="min-w-0">
        <div className="flex flex-wrap items-center gap-2">
          <h1 className="text-[clamp(22px,3.4vw,34px)] font-bold leading-tight tracking-[-0.02em] text-ink">{model}</h1>
          {connected ? (
            mock ? (
              <Badge tone="warn">Simulator · simulated values</Badge>
            ) : (
              <Badge tone="accent">{device?.hardwareId ?? "HP203"} · live</Badge>
            )
          ) : null}
        </div>
        <p className="mt-1 flex items-center gap-1.5 text-xs text-ink-dim"><Orbit size={14} />Drag to rotate</p>
      </div>

      {connected && <div className="pointer-events-auto flex items-center gap-3">
        <div
          role="img"
          aria-label={battery !== null ? `Battery ${battery}%` : "Battery level not reported"}
          className="grid h-[58px] w-[58px] shrink-0 place-items-center rounded-full"
          style={{
            background:
              battery !== null
                ? `conic-gradient(var(--color-accent) ${battery}%, var(--color-line) 0)`
                : "var(--color-line)",
          }}
        >
          <span className="numeral grid h-[48px] w-[48px] place-items-center rounded-full bg-canvas text-[13px] font-semibold text-ink">
            {battery !== null ? `${battery}%` : "—"}
          </span>
        </div>
        <div className="text-[13px] leading-snug text-ink">
          <div>Battery{state?.battery.charging ? " · charging" : ""}</div>
          {firmware ? (
            <Hint label="Firmware string decoded from the version response (command 0x01). Its field layout is a candidate interpretation pending confirmation.">
              <span className="cursor-help text-[12.5px] text-ink-dim underline decoration-dotted decoration-ink-faint/50 underline-offset-[3px]">
                Firmware {firmware}
              </span>
            </Hint>
          ) : (
            <div className="text-[12.5px] text-ink-dim">Firmware not reported</div>
          )}
        </div>
      </div>}
    </header>
  );
}


function DockCard({ title, busy, children }: { title: string; busy: boolean; children: ReactNode }) {
  const Icon = title === "Modes" ? Orbit : title === "Equalizer" ? SlidersHorizontal : Waves;

  return (
    <section className="glass-card">
      <h2 className="mb-3 flex items-center gap-2 text-sm font-semibold">
        <Icon className="dock-icon" size={30} aria-hidden />
        {title}
        {busy ? <Loader2 className="h-3 w-3 animate-spin text-accent" aria-hidden /> : null}
      </h2>
      {children}
    </section>
  );
}

/** Pill button in the dock. Accent fill marks the state confirmed by the headphones. */
function DockOption({
  pressed,
  disabled,
  onClick,
  children,
}: {
  pressed: boolean;
  disabled: boolean;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      aria-pressed={pressed}
      disabled={disabled}
      onClick={onClick}
      className={cn(
        "focus-ring flex-1 rounded-[10px] border px-1 py-2 text-[12px] transition-all duration-200",
        pressed
          ? "border-white bg-white font-semibold text-black"
          : "border-line text-ink hover:border-line-strong hover:bg-ink/[0.05]",
        disabled && "cursor-not-allowed",
        disabled && !pressed && "opacity-70 hover:border-line hover:bg-transparent",
      )}
    >
      {children}
    </button>
  );
}

function shortModel(model: string | undefined): string {
  const fallback = "HiTune Max5c";
  if (!model) return fallback;
  const trimmed = model.replace(/^UGREEN\s+/i, "").trim();
  return trimmed.length > 0 ? trimmed : fallback;
}
