import { useRef, type PointerEvent as ReactPointerEvent, type ReactNode } from "react";
import { Loader2, PlugZap } from "lucide-react";
import { Headphone3D } from "@/components/Headphone3D";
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
  controller,
  onOpenConnect,
}: {
  controller: DeviceController;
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
    <div className="flex flex-1 flex-col gap-3">
      <StudioHeader controller={controller} />

      <div className="relative flex min-h-[340px] flex-1 flex-col">
        <Headphone3D
          className="min-h-[340px]"
          noise={noise}
          eq={eq}
          gameMode={gameMode}
          spatialAudio={spatialAudio}
        />

        {!connected ? (
          <div className="pointer-events-none absolute inset-x-0 bottom-2 flex justify-center px-4">
            <div className="pointer-events-auto flex max-w-full flex-wrap items-center justify-center gap-x-3 gap-y-2 rounded-full border border-line bg-panel px-4 py-2 text-[12.5px] text-ink-dim backdrop-blur-xl">
              <span>
                {phaseBusy
                  ? "Opening the Bluetooth Classic control channel…"
                  : "No headphones connected — connect your HiTune Max5c to control it."}
              </span>
              <Button variant="primary" size="sm" onClick={onOpenConnect} disabled={phaseBusy}>
                <PlugZap className="h-3.5 w-3.5" />
                {phaseBusy ? "Connecting…" : "Connect headphones"}
              </Button>
            </div>
          </div>
        ) : null}
      </div>

      <div className="grid gap-3 md:grid-cols-[1.3fr_1.3fr_1fr]" style={{ perspective: "900px" }}>
        <DockCard title="Noise control" busy={busyNoise}>
          <div className="flex flex-wrap gap-1.5">
            {QUICK_ANC_MODES.map((mode) => (
              <DockOption
                key={mode}
                pressed={state?.ancMode === mode}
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
          <div className="flex flex-wrap gap-1.5">
            {EQ_PRESETS.map((preset) => (
              <DockOption
                key={preset}
                pressed={state?.eqPreset === preset}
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
          <div className="flex flex-wrap gap-1.5">
            <DockOption
              pressed={gameMode}
              disabled={!canControl}
              onClick={() => {
                if (state) void setGameMode(!state.audio.gameMode);
              }}
            >
              Game mode
            </DockOption>
            <DockOption
              pressed={spatialAudio}
              disabled={!canControl}
              onClick={() => {
                if (state) void setSpatialAudio(!state.audio.spatialAudio);
              }}
            >
              Spatial audio
            </DockOption>
          </div>
          {connected && state ? (
            <p className="mt-2 text-[11px] leading-relaxed text-ink-faint">
              {mock ? "Simulator — values are not from real hardware." : "Each change is confirmed by reading the status back."}
            </p>
          ) : null}
        </DockCard>
      </div>
    </div>
  );
}

function StudioHeader({ controller }: { controller: DeviceController }) {
  const { snapshot, connected, mock } = controller;
  const connection = snapshot?.connection;
  const device = snapshot?.device ?? null;
  const state = snapshot?.state ?? null;
  const phase = connection?.phase ?? "disconnected";
  const phaseBusy = phase === "connecting" || phase === "reconnecting";
  const battery = state?.battery.level ?? null;
  const firmware = device?.firmwareVersion ?? null;
  const model = shortModel(device?.model);

  const subtitle = !snapshot
    ? "Reading device state…"
    : connected
      ? mock
        ? "Drag to rotate · simulator connected, values are simulated — not from real hardware"
        : "Drag to rotate · live state read from the HiTune Max5c"
      : phaseBusy
        ? "Opening the Bluetooth Classic control channel…"
        : "Drag to rotate. Not connected — connect your HiTune Max5c to control noise, equalizer and modes.";

  return (
    <header className="flex flex-wrap items-start justify-between gap-4">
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
        <p className="mt-1 max-w-xl text-[13px] leading-relaxed text-ink-dim">{subtitle}</p>
      </div>

      <div className="flex items-center gap-3">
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
      </div>
    </header>
  );
}

/** Frosted dock card with the pointer-tilt effect from the design. */
function DockCard({ title, busy, children }: { title: string; busy: boolean; children: ReactNode }) {
  const ref = useRef<HTMLElement | null>(null);

  const handlePointerMove = (event: ReactPointerEvent<HTMLElement>) => {
    const card = ref.current;
    if (!card || event.pointerType === "touch") return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const rect = card.getBoundingClientRect();
    const x = (event.clientX - rect.left) / rect.width - 0.5;
    const y = (event.clientY - rect.top) / rect.height - 0.5;
    card.style.transform = `rotateX(${(-y * 10).toFixed(2)}deg) rotateY(${(x * 10).toFixed(2)}deg) translateZ(8px)`;
  };

  const resetTilt = () => {
    if (ref.current) ref.current.style.transform = "";
  };

  return (
    <section
      ref={ref}
      className="glass-card"
      onPointerMove={handlePointerMove}
      onPointerLeave={resetTilt}
      onPointerCancel={resetTilt}
    >
      <h2 className="mb-2.5 flex items-center gap-1.5 text-[12px] font-normal text-ink-dim">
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
        "focus-ring flex-1 whitespace-nowrap rounded-[10px] border px-2.5 py-2 text-[12px] transition-all duration-200",
        pressed
          ? "border-accent bg-accent font-semibold text-accent-ink shadow-[0_0_18px_-4px_var(--color-accent)]"
          : "border-line text-ink hover:border-line-strong hover:bg-ink/[0.05]",
        disabled && "cursor-not-allowed",
        disabled && !pressed && "opacity-45 hover:border-line hover:bg-transparent",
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
