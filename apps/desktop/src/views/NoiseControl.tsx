import { useState } from "react";
import { Check, Loader2, ShieldCheck } from "lucide-react";
import { Panel, PageHeader, Note, DisconnectedNotice, SkeletonLine } from "@/components/Panel";
import { Badge } from "@/components/ui/badge";
import type { DeviceController } from "@/hooks/useDevice";
import { ANC_META } from "@/lib/labels";
import { ANC_MODES, type AncMode } from "@/lib/types";
import { cn, hexByte } from "@/lib/utils";

export function NoiseControl({ controller }: { controller: DeviceController }) {
  const { snapshot, connected, canControl, pending, setAnc } = controller;
  const [target, setTarget] = useState<AncMode | null>(null);
  const state = snapshot?.state;
  const current = state?.ancMode;

  const apply = async (mode: AncMode) => {
    if (!canControl) return;
    setTarget(mode);
    try {
      await setAnc(mode);
    } finally {
      setTarget(null);
    }
  };

  return (
    <div>
      <PageHeader
        eyebrow="Noise Control"
        title="Active noise cancellation"
        description="Switch between Off, Transparency and the four cancellation depths. The active card always reflects the last status read from the headphones."
      />

      {!connected ? <DisconnectedNotice /> : null}

      {!snapshot ? (
        <Panel className="mt-4 h-40">
          <SkeletonLine className="w-32" />
          <SkeletonLine className="mt-4 w-2/3" />
        </Panel>
      ) : null}

      {connected && state ? (
        <div className="rise">
          <CurrentModeBanner mode={state.ancMode} raw={state.ancRaw} busy={pending === "Noise control"} />

          <div className="mt-5 grid gap-3 md:grid-cols-2 xl:grid-cols-3">
            {ANC_MODES.map((mode) => {
              const meta = ANC_META[mode];
              const Icon = meta.icon;
              const isActive = current === mode;
              const isBusy = target === mode;
              return (
                <button
                  key={mode}
                  type="button"
                  disabled={!canControl || current === mode}
                  onClick={() => void apply(mode)}
                  aria-pressed={isActive}
                  className={cn(
                    "focus-ring group relative flex flex-col rounded-[14px] border p-4 text-left transition-[border-color,background,transform] duration-150",
                    isActive
                      ? "accent-ring border-accent/40 bg-accent/[0.055]"
                      : "border-line bg-panel hover:border-line-strong hover:bg-panel-2",
                    !canControl && !isActive && "opacity-60",
                    canControl && !isActive && "active:scale-[0.995]",
                  )}
                >
                  <div className="flex items-start justify-between">
                    <div
                      className={cn(
                        "grid h-10 w-10 place-items-center rounded-[11px] border transition-colors",
                        isActive
                          ? "border-accent/35 bg-accent/15 text-accent"
                          : "border-line-strong bg-panel-2 text-ink-dim group-hover:text-ink",
                      )}
                    >
                      <Icon className="h-[18px] w-[18px]" strokeWidth={1.8} />
                    </div>
                    {isActive ? (
                      <Badge tone="accent">
                        <Check className="h-3 w-3" />
                        Active
                      </Badge>
                    ) : isBusy ? (
                      <Badge tone="info">
                        <Loader2 className="h-3 w-3 animate-spin" />
                        Applying
                      </Badge>
                    ) : null}
                  </div>
                  <div className="mt-4 flex items-baseline justify-between gap-2">
                    <div className="text-[14px] font-semibold tracking-tight text-ink">{meta.label}</div>
                    <span className="font-mono text-[10.5px] text-ink-faint">{ancWirePreview(mode)}</span>
                  </div>
                  <p className="mt-1 text-[12.5px] leading-relaxed text-ink-dim">{meta.description}</p>
                </button>
              );
            })}
          </div>

          {current === "unknown" ? (
            <Note tone="warn" className="mt-5">
              The headphones reported an unrecognized noise-control byte ({hexByte(state.ancRaw)}). The current mode is
              shown as unknown rather than guessed; picking a mode below will send a verified value.
            </Note>
          ) : null}

          <Note tone="ok" className="mt-5">
            <strong className="font-medium text-ink">Verified on hardware:</strong> all six modes, plus confirmation by
            re-reading the 22-byte status response after every change as the UG1 control protocol requires.
          </Note>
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

const WIRE_PREVIEW: Record<Exclude<AncMode, "unknown">, string> = {
  off: "0xD0",
  transparency: "0xD2",
  adaptive: "0xD1",
  deep: "0xA1",
  medium: "0xB1",
  light: "0xC1",
};

function ancWirePreview(mode: Exclude<AncMode, "unknown">): string {
  return WIRE_PREVIEW[mode];
}

function CurrentModeBanner({ mode, raw, busy }: { mode: AncMode; raw: number; busy: boolean }) {
  const meta = ANC_META[mode];
  const Icon = meta.icon;
  return (
    <Panel className="relative overflow-hidden">
      <div className="accent-glow pointer-events-none absolute inset-0" />
      <div className="relative flex items-center justify-between gap-4">
        <div className="flex items-center gap-4">
          <div className="grid h-14 w-14 place-items-center rounded-2xl border border-accent/25 bg-accent/[0.08] text-accent">
            <Icon className="h-6 w-6" strokeWidth={1.7} />
          </div>
          <div>
            <div className="eyebrow mb-1">Current mode on the headphones</div>
            <div className="text-[20px] font-semibold tracking-tight text-ink">{meta.label}</div>
            <div className="mt-0.5 text-[12px] text-ink-faint">
              Raw status byte {hexByte(raw)} · {busy ? "waiting for device confirmation…" : "confirmed by status read-back"}
            </div>
          </div>
        </div>
        <div className="hidden items-center gap-2 text-[11.5px] text-ink-faint sm:flex">
          <ShieldCheck className="h-3.5 w-3.5 text-accent/80" />
          Command 0x09
        </div>
      </div>
    </Panel>
  );
}
