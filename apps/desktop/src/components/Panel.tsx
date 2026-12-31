import type { ReactNode } from "react";
import { AlertCircle, CheckCircle2, Info } from "lucide-react";
import { cn } from "@/lib/utils";

/** Elevated card used across every view. */
export function Panel({
  children,
  className,
  as: Tag = "section",
}: {
  children: ReactNode;
  className?: string;
  as?: "section" | "div" | "article";
}) {
  return <Tag className={cn("surface p-5", className)}>{children}</Tag>;
}

/** Page heading with an optional description and trailing actions. */
export function PageHeader({
  eyebrow,
  title,
  description,
  actions,
}: {
  eyebrow: string;
  title: string;
  description?: string;
  actions?: ReactNode;
}) {
  return (
    <header className="mb-6 flex items-end justify-between gap-4">
      <div className="min-w-0">
        <div className="eyebrow mb-1.5">{eyebrow}</div>
        <h1 className="text-[22px] font-semibold leading-tight tracking-[-0.02em] text-ink">{title}</h1>
        {description ? <p className="mt-1 max-w-2xl text-[13px] text-ink-dim">{description}</p> : null}
      </div>
      {actions ? <div className="flex shrink-0 items-center gap-2">{actions}</div> : null}
    </header>
  );
}

/** Small uppercase section label inside a panel. */
export function SectionLabel({ children, className }: { children: ReactNode; className?: string }) {
  return <div className={cn("eyebrow", className)}>{children}</div>;
}

/** Key/value row used in device info and diagnostics panels. */
export function InfoRow({
  label,
  children,
  mono = false,
}: {
  label: string;
  children: ReactNode;
  mono?: boolean;
}) {
  return (
    <div className="flex items-start justify-between gap-6 border-b border-line/70 py-2.5 last:border-b-0">
      <dt className="shrink-0 text-[12.5px] text-ink-faint">{label}</dt>
      <dd
        className={cn(
          "min-w-0 break-words text-right text-[12.5px] text-ink",
          mono && "font-mono text-[11.5px] text-ink-dim",
        )}
      >
        {children}
      </dd>
    </div>
  );
}

/** Inline status/notice strip. */
export function Note({
  tone = "info",
  children,
  className,
}: {
  tone?: "info" | "warn" | "ok" | "danger";
  children: ReactNode;
  className?: string;
}) {
  const Icon = tone === "ok" ? CheckCircle2 : tone === "info" ? Info : AlertCircle;
  return (
    <div
      className={cn(
        "flex items-start gap-2.5 rounded-[10px] border px-3.5 py-2.5 text-[12.5px] leading-relaxed",
        tone === "info" && "border-info/20 bg-info/[0.06] text-ink-dim",
        tone === "warn" && "border-warn/25 bg-warn/[0.06] text-ink-dim",
        tone === "danger" && "border-danger/30 bg-danger/[0.07] text-danger",
        tone === "ok" && "border-accent/25 bg-accent/[0.06] text-ink-dim",
        className,
      )}
    >
      <Icon
        className={cn(
          "mt-[2px] h-3.5 w-3.5 shrink-0",
          tone === "info" && "text-info",
          tone === "warn" && "text-warn",
          tone === "danger" && "text-danger",
          tone === "ok" && "text-accent",
        )}
      />
      <div className="min-w-0">{children}</div>
    </div>
  );
}

/** Shown wherever a feature depends on a live device connection. */
export function DisconnectedNotice() {
  return (
    <Note tone="info">
      Connect your HiTune Max5c from the Devices button in the top bar to view and change live settings. Nothing is
      shown or sent while no control channel is open.
    </Note>
  );
}

/** Placeholder line while state has not arrived yet. */
export function SkeletonLine({ className }: { className?: string }) {
  return <div className={cn("shimmer h-4 rounded-md", className)} />;
}
