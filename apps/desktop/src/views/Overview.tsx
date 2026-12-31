import { useRef, type PointerEvent as ReactPointerEvent, type ReactNode } from "react";
import { Bluetooth, Loader2, Music2, Orbit, SlidersHorizontal, Waves } from "lucide-react";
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
    <div className="flex flex-1 flex-col gap-3 lg:flex-row lg:gap-4">
      <div className="sky-stage rise relative flex min-w-0 flex-1 flex-col overflow-hidden">
        <Sky connected={connected} />
        <StudioHeader controller={controller} />
        <Headphone3D
          className="min-h-[300px]"
          noise={noise}
          eq={eq}
          gameMode={gameMode}
          spatialAudio={spatialAudio}
        />

        {!connected ? (
          <div className="relative flex justify-center pb-5">
              <Button variant="primary" className="pair-button" onClick={onOpenConnect} disabled={phaseBusy}>
                <Bluetooth className="h-4 w-4" />
                {phaseBusy || controller.pending === "Connecting" ? "Connecting…" : controller.scanning ? "Searching…" : "Connect headphones"}
              </Button>
          </div>
        ) : null}
      </div>

      <div className="grid gap-3 md:grid-cols-[1.3fr_1.3fr_1fr] lg:w-[clamp(340px,30vw,420px)] lg:shrink-0 lg:grid-cols-1 lg:content-start" style={{ perspective: "900px" }}>
        <DockCard title="Noise control" busy={busyNoise}>
          <div className="grid grid-cols-3 gap-1.5">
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
          <div className="grid grid-cols-2 gap-1.5">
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

/** Frosted dock card with the pointer-tilt effect from the design. */
function DockCard({ title, busy, children }: { title: string; busy: boolean; children: ReactNode }) {
  const ref = useRef<HTMLElement | null>(null);
  const Icon = title === "Modes" ? Orbit : title === "Equalizer" ? SlidersHorizontal : Waves;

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

function Sky({ connected }: { connected: boolean }) {
  return (
    <div aria-hidden className="sky-art pointer-events-none absolute inset-0">
      <span className="meteor" /><span className="meteor" />
      <svg className="cloud-bank" viewBox="0 0 1000 140" preserveAspectRatio="none">
        <path fill="currentColor" opacity=".5" d="M0 5Q60 0 80 60Q150 20 182 92Q244 68 270 112Q450 150 735 116Q770 64 831 85Q850 24 908 49Q950 0 1000 10V140H0Z" />
        <path fill="currentColor" d="M0 62Q58 46 93 100Q154 70 188 122Q219 103 262 129Q540 155 772 123Q814 82 869 108Q906 56 946 87Q966 60 1000 56V140H0Z" />
      </svg>
      <svg className="cloud-pal" viewBox="0 0 150 114" fill="none" strokeLinecap="round">
        <path d="M32 66C25 -8 125 -8 118 66" stroke="#644e90" strokeWidth="10" />
        <path d="M32 57C32 -5 118 -5 118 57" stroke="#c1a5ff" strokeWidth="6" />
        <path fill="#fffaff" stroke="#fff" strokeWidth="4" d="M40 96C9 96 10 52 40 51C48 13 100 15 109 51C139 50 143 96 111 96Q75 109 40 96Z" />
        <g fill="#ff98bc"><ellipse cx="50" cy="77" rx="8" ry="4"/><ellipse cx="100" cy="77" rx="8" ry="4"/></g>
        <g stroke="#513965" strokeWidth="4">
          {connected ? <path className="blink" d="M56 65v5m38 -5v5"/> : <path d="M50 67q6 7 12 0m26 0q6 7 12 0"/>}
          <path d="M70 74q5 7 10 0"/>
        </g>
        <path stroke="#7958b0" strokeWidth="21" d="M18 61v17m114 -17v17"/>
        <path stroke="#e3c9ff" strokeWidth="9" d="M13 61v15m124 -15v15"/>
      </svg>
      <Music2 className="sky-note" size={36} strokeWidth={3} />
      {[[10,39,16],[25,28,26],[30,70,14],[70,24,14],[85,54,26],[74,73,20],[92,34,12]].map(([left,top,width], i) => (
        <svg key={left} className="twinkle" viewBox="0 0 24 24" style={{left:`${left}%`, top:`${top}%`, width, animationDelay:`-${i * .7}s`}}>
          <path fill="currentColor" d="M12 0Q14 10 24 12Q14 14 12 24Q10 14 0 12Q10 10 12 0"/>
        </svg>
      ))}
    </div>
  );
}

function shortModel(model: string | undefined): string {
  const fallback = "HiTune Max5c";
  if (!model) return fallback;
  const trimmed = model.replace(/^UGREEN\s+/i, "").trim();
  return trimmed.length > 0 ? trimmed : fallback;
}
