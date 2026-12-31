import {
  AudioLines,
  Bluetooth,
  Headphones,
  Info,
  RefreshCw,
  Settings2,
  SlidersHorizontal,
  Waves,
  type LucideIcon,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { StatusPill } from "@/components/StatusPill";
import { Hint } from "@/components/ui/tooltip";
import type { DeviceController } from "@/hooks/useDevice";
import { cn } from "@/lib/utils";

export type ViewId = "overview" | "noise" | "equalizer" | "audio" | "device" | "about";

interface NavItem {
  id: ViewId;
  label: string;
  icon: LucideIcon;
}

const NAV: NavItem[] = [
  { id: "overview", label: "Studio", icon: Headphones },
  { id: "noise", label: "Noise", icon: Waves },
  { id: "equalizer", label: "Equalizer", icon: SlidersHorizontal },
  { id: "audio", label: "Audio", icon: AudioLines },
  { id: "device", label: "Device", icon: Settings2 },
  { id: "about", label: "About", icon: Info },
];

/** Slim top strip: brand, section navigation, connection state and device actions. */
export function NavStrip({
  current,
  onNavigate,
  onOpenConnect,
  controller,
}: {
  current: ViewId;
  onNavigate: (view: ViewId) => void;
  onOpenConnect: () => void;
  controller: DeviceController;
}) {
  const { snapshot, connected, pending, refresh } = controller;
  const refreshing = pending === "Refreshing";

  return (
    <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
      <div className="flex items-center gap-2 text-[13px] font-semibold tracking-tight text-ink">
        <span className="grid h-7 w-7 place-items-center rounded-[9px] border border-line bg-panel text-accent backdrop-blur">
          <Headphones className="h-4 w-4" strokeWidth={1.9} />
        </span>
        <span>UGREEN Studio</span>
      </div>

      <nav
        aria-label="Sections"
        className="flex flex-wrap items-center gap-0.5 rounded-full border border-line bg-panel p-1 backdrop-blur"
      >
        {NAV.map((item) => {
          const Icon = item.icon;
          const active = current === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onNavigate(item.id)}
              aria-current={active ? "page" : undefined}
              className={cn(
                "focus-ring flex items-center gap-1.5 rounded-full px-3 py-1.5 text-[12px] transition-colors duration-150",
                active
                  ? "bg-accent/15 font-semibold text-accent"
                  : "text-ink-dim hover:bg-ink/[0.05] hover:text-ink",
              )}
            >
              <Icon className="h-3.5 w-3.5" strokeWidth={1.9} />
              {item.label}
            </button>
          );
        })}
      </nav>

      <div className="flex items-center gap-2">
        <StatusPill connection={snapshot?.connection} />
        <Hint label={connected ? "Re-read state from the headphones" : "Connect headphones to refresh"}>
          <Button
            variant="secondary"
            size="iconSm"
            onClick={() => void refresh()}
            disabled={!connected || pending !== null}
            loading={refreshing}
            aria-label="Refresh device state"
          >
            {refreshing ? null : <RefreshCw className="h-3.5 w-3.5" />}
          </Button>
        </Hint>
        <Button variant="secondary" size="sm" onClick={onOpenConnect} aria-label="Select headphones">
          <Bluetooth className="h-3.5 w-3.5 text-accent" />
          Devices
        </Button>
      </div>
    </div>
  );
}
