import { useState } from "react";
import { Check, Loader2, SlidersHorizontal } from "lucide-react";
import { CustomEq } from "./CustomEq";
import { Panel, PageHeader, Note, DisconnectedNotice, SkeletonLine } from "@/components/Panel";
import { Badge } from "@/components/ui/badge";
import type { DeviceController } from "@/hooks/useDevice";
import { EQ_META } from "@/lib/labels";
import { EQ_PRESETS, type EqPreset } from "@/lib/types";
import { cn, hexByte } from "@/lib/utils";

export function Equalizer({ controller, wired }: { controller: DeviceController; wired: boolean }) {
  const { snapshot, connected, canControl, pending, setEq } = controller;
  const [target, setTarget] = useState<EqPreset | null>(null);
  const state = snapshot?.state;
  const current = state?.eqPreset;
  const device = wired ? "max5c-usb" : snapshot?.connection.address ?? "local";

  const apply = async (preset: EqPreset) => {
    if (!canControl) return;
    setTarget(preset);
    try {
      await setEq(preset);
    } finally {
      setTarget(null);
    }
  };

  return (
    <div>
      <PageHeader
        eyebrow="Equalizer"
        title="Sound profile"
        description={wired ? "USB audio ? Preview local files and save your mix. Hardware presets require Bluetooth." : "Preview a custom mix locally or choose one of eight presets stored on your headphones. Both effects can stack."}
      />
      <CustomEq key={device} device={device} />

      {!wired && !connected ? <DisconnectedNotice /> : null}

      {!snapshot ? (
        <Panel className="mt-4 h-44">
          <SkeletonLine className="w-28" />
          <SkeletonLine className="mt-4 w-1/2" />
        </Panel>
      ) : null}

      {connected && state ? (
        <div className="rise">
          <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <div className="grid h-10 w-10 place-items-center rounded-[11px] border border-accent/25 bg-accent/[0.08] text-accent">
                <SlidersHorizontal className="h-[18px] w-[18px]" strokeWidth={1.8} />
              </div>
              <div>
                <div className="eyebrow">Active preset on the headphones</div>
                <div className="text-[16px] font-semibold tracking-tight text-ink">
                  {EQ_META[state.eqPreset].label}
                  <span className="ml-2 font-mono text-[11px] font-normal text-ink-faint">
                    code {hexByte(state.eqRaw)}
                  </span>
                </div>
              </div>
            </div>
            {pending === "Equalizer" ? (
              <Badge tone="info">
                <Loader2 className="h-3 w-3 animate-spin" />
                Waiting for confirmation
              </Badge>
            ) : (
              <Badge tone="accent">
                <Check className="h-3 w-3" />
                Confirmed by status read-back
              </Badge>
            )}
          </div>

          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            {EQ_PRESETS.map((preset) => {
              const meta = EQ_META[preset];
              const isActive = current === preset;
              const isBusy = target === preset;
              return (
                <button
                  key={preset}
                  type="button"
                  disabled={!canControl || isActive}
                  onClick={() => void apply(preset)}
                  aria-pressed={isActive}
                  className={cn(
                    "focus-ring group flex flex-col rounded-[14px] border p-4 text-left transition-[border-color,background,transform] duration-150",
                    isActive
                      ? "accent-ring border-accent/40 bg-accent/[0.055]"
                      : "border-line bg-panel hover:border-line-strong hover:bg-panel-2",
                    !canControl && !isActive && "opacity-60",
                    canControl && !isActive && "active:scale-[0.995]",
                  )}
                >
                  <svg viewBox="0 0 200 78" className="preset-art" aria-hidden>
                    {Array.from({ length: 20 }, (_, n) => (
                      <path key={n} d={Array.from({ length: 61 }, (_, i) => {
                        const a = i / 60;
                        const phase = EQ_PRESETS.indexOf(preset) * 0.83;
                        const y = 30 + n * 0.95 + Math.sin(a * (7 + phase) + phase + n * 0.08) * 22 * Math.sin(Math.PI * a);
                        return `${i ? "L" : "M"}${(a * 200).toFixed(1)} ${y.toFixed(1)}`;
                      }).join(" ")} />
                    ))}
                  </svg>
                  <div className="flex w-full items-start justify-between gap-2">
                    <div>
                      <div className="text-[14px] font-semibold tracking-tight text-ink">{meta.label}</div>
                      <p className="mt-0.5 min-h-[34px] text-[12px] leading-snug text-ink-dim">{meta.tagline}</p>
                    </div>
                    {isActive ? (
                      <span className="mt-0.5 grid h-5 w-5 shrink-0 place-items-center rounded-full bg-accent text-accent-ink">
                        <Check className="h-3 w-3" strokeWidth={2.6} />
                      </span>
                    ) : isBusy ? (
                      <Loader2 className="mt-0.5 h-4 w-4 shrink-0 animate-spin text-info" />
                    ) : null}
                  </div>

                  <EqCurve curve={meta.curve} active={isActive} />

                  <div className="mt-2 flex items-center justify-between text-[10.5px] text-ink-faint">
                    <span className="font-mono">{eqCode(preset)}</span>
                    <span className="uppercase tracking-[0.12em]">{isActive ? "Active" : isBusy ? "Applying" : "Preset"}</span>
                  </div>
                </button>
              );
            })}
          </div>

          {current === "unknown" ? (
            <Note tone="warn" className="mt-5">
              The headphones reported an EQ code outside the verified table ({hexByte(state.eqRaw)}). It is shown as
              unrecognized rather than mapped to a preset.
            </Note>
          ) : null}

        </div>
      ) : null}

      {connected && !state ? (
        <Note tone="info" className="mt-4">
          No status snapshot has arrived yet. Press Refresh in the top bar to re-read the headphones.
        </Note>
      ) : null}
    </div>
  );
}

const EQ_CODES: Record<Exclude<EqPreset, "unknown">, string> = {
  classic: "0x00",
  jazz: "0x01",
  electronic: "0x02",
  pop: "0x03",
  classical: "0x04",
  rock: "0x05",
  bass: "0x06",
  treble: "0x07",
};

function eqCode(preset: Exclude<EqPreset, "unknown">): string {
  return EQ_CODES[preset];
}

/** Generic response-shape illustration built from the preset's relative curve. */
function EqCurve({ curve, active }: { curve: number[]; active: boolean }) {
  const width = 128;
  const height = 36;
  const mid = height / 2;
  const points = curve
    .map((gain, index) => {
      const x = curve.length > 1 ? (index / (curve.length - 1)) * width : width / 2;
      const y = mid - gain * (height * 0.42);
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(" ");
  return (
    <svg
      viewBox={`0 0 ${width} ${height}`}
      className="mt-3 h-9 w-full"
      preserveAspectRatio="none"
      aria-hidden
    >
      <line x1="0" y1={mid} x2={width} y2={mid} stroke="currentColor" className="text-line-strong" strokeWidth="0.75" strokeDasharray="2 3" />
      <polyline
        pathLength={1}
        points={points}
        fill="none"
        stroke="currentColor"
        className={active ? "text-accent" : "text-ink-faint"}
        strokeWidth={active ? 1.8 : 1.3}
        strokeLinecap="round"
        strokeLinejoin="round"
        vectorEffect="non-scaling-stroke"
      />
    </svg>
  );
}
