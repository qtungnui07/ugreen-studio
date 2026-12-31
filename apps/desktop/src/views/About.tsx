import { ExternalLink, Github, Headphones, Info, Scale, ShieldAlert } from "lucide-react";
import { Panel, PageHeader, Note, InfoRow } from "@/components/Panel";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import type { DeviceController } from "@/hooks/useDevice";
import { FEATURE_STATUS_LABEL, FEATURE_STATUS_TONE } from "@/lib/labels";

const REFERENCES = [
  {
    label: "Gadgetbridge — UGREEN HiTune Max5c support (PR #6854)",
    href: "https://github.com/Freeyourgadget/Gadgetbridge/pull/6854",
  },
  {
    label: "tzy3454u/ugreen-headphone-control — independent Python client",
    href: "https://github.com/tzy3454u/ugreen-headphone-control",
  },
  {
    label: "andrewandneil/ugreen-headphone-control — Windows/Linux/Rust client",
    href: "https://github.com/andrewandneil/ugreen-headphone-control",
  },
  {
    label: "Gadgetbridge documentation — UGREEN headphones",
    href: "https://gadgetbridge.org/gadgets/headphones/ugreen/",
  },
];

const THIRD_PARTY = [
  { name: "Tauri", license: "MIT / Apache-2.0", role: "Desktop shell and IPC" },
  { name: "React", license: "MIT", role: "User interface" },
  { name: "Tailwind CSS", license: "MIT", role: "Styling" },
  { name: "shadcn/ui primitives (Radix UI, CVA, clsx, tailwind-merge)", license: "MIT", role: "UI primitives" },
  { name: "three.js", license: "MIT", role: "3D headphone stage and sound-wave animation" },
  { name: "Sora (via @fontsource/sora)", license: "SIL Open Font License 1.1", role: "Interface typeface" },
  { name: "Lucide", license: "ISC", role: "Icons" },
  { name: "Rust crates: serde, serde_json, thiserror, tokio, windows-sys, winreg, objc2-io-bluetooth", license: "MIT / Apache-2.0", role: "Backend libraries" },
];

export function About({ controller }: { controller: DeviceController }) {
  const { appInfo, snapshot } = controller;
  const features = snapshot?.features ?? [];

  return (
    <div>
      <PageHeader
        eyebrow="About"
        title="UGREEN Studio"
        description="An independent, open-source desktop companion for the UGREEN HiTune Max5c (HP203)."
      />

      <div className="grid gap-4 xl:grid-cols-[1.1fr_1fr]">
        <Panel>
          <div className="flex items-start gap-4">
            <div className="grid h-12 w-12 shrink-0 place-items-center rounded-[13px] border border-accent/25 bg-accent/[0.08] text-accent">
              <Headphones className="h-5 w-5" strokeWidth={1.8} />
            </div>
            <div className="min-w-0">
              <h2 className="text-[17px] font-semibold tracking-tight text-ink">UGREEN Studio</h2>
              <p className="mt-1 text-[12.5px] leading-relaxed text-ink-dim">
                Built as a clean-room implementation. It targets the UGREEN HiTune Max5c (hardware identifier HP203) over
                the Bluetooth Classic UG1 control protocol on RFCOMM channel 1.
              </p>
            </div>
          </div>

          <dl className="mt-5">
            <InfoRow label="Application version">{appInfo?.appVersion ?? "0.1.0"}</InfoRow>
            <InfoRow label="Protocol implementation version" mono>
              {appInfo?.protocolVersion ?? "0.1.0"}
            </InfoRow>
            <InfoRow label="Target device">{appInfo?.targetDevice ?? "UGREEN HiTune Max5c"}</InfoRow>
            <InfoRow label="Hardware ID" mono>
              {appInfo?.hardwareId ?? "HP203"}
            </InfoRow>
            <InfoRow label="License">{appInfo?.license ?? "MIT"}</InfoRow>
          </dl>

          <div className="mt-4 flex flex-wrap items-center gap-2">
            {appInfo?.repositoryUrl ? (
              <Button asChild variant="secondary" size="sm">
                <a href={appInfo.repositoryUrl} target="_blank" rel="noreferrer noopener">
                  <Github className="h-3.5 w-3.5" />
                  Project on GitHub
                  <ExternalLink className="h-3 w-3" />
                </a>
              </Button>
            ) : (
              <span className="rounded-lg border border-line bg-panel-2 px-3 py-2 text-[12px] text-ink-faint">
                GitHub URL not configured in this local build (set UGREEN_STUDIO_REPOSITORY_URL).
              </span>
            )}
          </div>
        </Panel>

        <div className="flex flex-col gap-4">
          <Panel>
            <div className="mb-3 flex items-center gap-2">
              <Scale className="h-4 w-4 text-accent" />
              <div className="eyebrow">Open-source licenses</div>
            </div>
            <ul className="flex flex-col gap-2 text-[12.5px]">
              <li className="flex items-center justify-between gap-3 border-b border-line/70 pb-2">
                <span className="text-ink">UGREEN Studio</span>
                <span className="font-mono text-[11.5px] text-ink-dim">MIT</span>
              </li>
              {THIRD_PARTY.map((item) => (
                <li key={item.name} className="flex items-start justify-between gap-3 border-b border-line/70 pb-2 last:border-b-0 last:pb-0">
                  <span className="min-w-0">
                    <span className="block text-ink">{item.name}</span>
                    <span className="block text-[11.5px] text-ink-faint">{item.role}</span>
                  </span>
                  <span className="shrink-0 font-mono text-[11px] text-ink-dim">{item.license}</span>
                </li>
              ))}
            </ul>
            <p className="mt-3 text-[11.5px] leading-relaxed text-ink-faint">
              Full texts and attribution notes are in LICENSE and THIRD_PARTY_NOTICES.md. Protocol facts were derived from
              independently inspected public source and live device responses; no GPL code was copied.
            </p>
          </Panel>

          <Note tone="warn">
            <strong className="font-medium text-ink">Not affiliated with UGREEN.</strong> HiTune and UGREEN are trademarks
            of their owner. This is a community tool with no official endorsement; use it at your own risk.
          </Note>
        </div>

        <Panel className="xl:col-span-2">
          <div className="mb-3 flex items-center justify-between gap-3">
            <div className="eyebrow">Verified feature matrix</div>
            <span className="text-[11px] text-ink-faint">Status is defined in docs/protocol-research.md</span>
          </div>
          {features.length === 0 ? (
            <Note tone="info">Feature data is not available yet.</Note>
          ) : (
            <ul className="grid gap-2.5 md:grid-cols-2">
              {features.map((feature) => (
                <li key={feature.id} className="surface-inset px-3.5 py-3">
                  <div className="flex items-start justify-between gap-3">
                    <span className="text-[12.5px] font-medium text-ink">{feature.name}</span>
                    <Badge tone={FEATURE_STATUS_TONE[feature.status]}>{FEATURE_STATUS_LABEL[feature.status]}</Badge>
                  </div>
                  <p className="mt-1.5 text-[12px] leading-relaxed text-ink-dim">{feature.detail}</p>
                  {feature.controlExposed ? (
                    <div className="mt-2 text-[11px] text-accent/80">Shown in the app</div>
                  ) : (
                    <div className="mt-2 text-[11px] text-ink-faint">Not exposed in the app</div>
                  )}
                </li>
              ))}
            </ul>
          )}
        </Panel>

        <Panel className="xl:col-span-2">
          <div className="mb-3 flex items-center gap-2">
            <Info className="h-4 w-4 text-accent" />
            <div className="eyebrow">Protocol research references</div>
          </div>
          <ul className="flex flex-col gap-2">
            {REFERENCES.map((ref) => (
              <li key={ref.href}>
                <a
                  href={ref.href}
                  target="_blank"
                  rel="noreferrer noopener"
                  className="focus-ring group flex items-center justify-between gap-3 rounded-[10px] border border-line bg-panel-2/50 px-3.5 py-2.5 text-[12.5px] text-ink-dim transition-colors hover:border-line-strong hover:text-ink"
                >
                  <span className="min-w-0 truncate">{ref.label}</span>
                  <ExternalLink className="h-3.5 w-3.5 shrink-0 text-ink-faint group-hover:text-ink-dim" />
                </a>
              </li>
            ))}
          </ul>
          <div className="mt-3 flex items-start gap-2 text-[11.5px] leading-relaxed text-ink-faint">
            <ShieldAlert className="mt-0.5 h-3.5 w-3.5 shrink-0" />
            Firmware flashing is intentionally not implemented: the update protocol, integrity validation and recovery
            behavior are unknown.
          </div>
        </Panel>
      </div>
    </div>
  );
}
