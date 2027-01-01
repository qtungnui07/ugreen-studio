import { useCallback, useEffect, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { AlertTriangle, Info, X } from "lucide-react";
import { NavStrip, type ViewId } from "@/components/NavStrip";
import { ConnectPanel } from "@/components/ConnectPanel";
import { TooltipProvider } from "@/components/ui/tooltip";
import { useDevice } from "@/hooks/useDevice";
import { Overview } from "@/views/Overview";
import { NoiseControl } from "@/views/NoiseControl";
import { Equalizer } from "@/views/Equalizer";
import { Audio } from "@/views/Audio";
import { DeviceSettings } from "@/views/DeviceSettings";
import { About } from "@/views/About";

import { loadProfile, saveProfile, models, type Profile } from "@/lib/models";
import { PreviewStudio, Setup } from "@/views/Setup";

export default function App() {
  const [profile, setProfile] = useState(() => loadProfile());
  const [editing, setEditing] = useState(false);
  if (!profile || editing) return <Setup current={profile} cancel={() => setEditing(false)} done={next => {
    saveProfile(next);
    setProfile(next);
    setEditing(false);
  }} />;
  return <div className="flex h-full flex-col bg-canvas">
    <div className="flex shrink-0 justify-center py-1 text-xs text-ink-dim">
      <button className="rounded-full px-4 py-1 hover:bg-panel-2" onClick={() => setEditing(true)}>{models[profile.model]} &middot; {profile.finish} &middot; <span className="text-accent">Devices &amp; color</span></button>
    </div>
    <div className="min-h-0 flex-1">{profile.model === "max5c" ? <MaxStudio profile={profile}/> : <TooltipProvider><PreviewStudio profile={profile}/></TooltipProvider>}</div>
  </div>;
}

function MaxStudio({ profile }: { profile: Profile }) {
  const [usbOutput, setUsbOutput] = useState<string | null | undefined>(undefined);
  useEffect(() => {
    let stopped = false;
    let timer: number | undefined;
    async function scan() {
      const output = await invoke<string | null>("max5c_usb").catch(() => undefined);
      if (stopped) return;
      setUsbOutput(previous => output === undefined ? previous ?? null : output);
      timer = window.setTimeout(scan, 2000);
    }
    void scan();
    return () => { stopped = true; window.clearTimeout(timer); };
  }, []);
  const controller = useDevice(usbOutput === undefined ? undefined : usbOutput !== null, profile.address);
  const wired = !!usbOutput && !controller.connected;
  const [view, setView] = useState<ViewId>("overview");
  const [connectOpen, setConnectOpen] = useState(false);
  const [includeSimulator, setIncludeSimulator] = useState(false);

  useEffect(() => {
    if (wired && (view === "noise" || view === "audio")) setView("overview");
  }, [wired, view]);
  const openConnect = useCallback(() => setConnectOpen(true), []);
  const closeConnect = useCallback(() => setConnectOpen(false), []);

  return (
    <TooltipProvider delayDuration={250}>
      <div className="app-bg h-full overflow-y-auto text-ink">
        <main className="mx-auto flex min-h-full w-full max-w-[1100px] flex-col gap-3 p-5 lg:has-[.studio-stage]:max-w-[1600px]">
          <NavStrip current={view} onNavigate={setView} onOpenConnect={openConnect} controller={controller} usb={!!usbOutput} />
          {usbOutput && (!wired || view !== "overview") && (
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 rounded-xl border border-accent/20 bg-accent/5 px-4 py-2 text-xs text-ink-dim">
              <strong className="text-accent">Max5c · USB audio</strong>
              <span>Windows default: {usbOutput}</span>
              {!controller.connected && <span>Bluetooth required for battery, ANC and hardware presets.</span>}
              {view !== "equalizer" && <button className="focus-ring ml-auto text-accent" onClick={() => setView("equalizer")}>Custom EQ →</button>}
            </div>
          )}

          {(controller.error || controller.notice) && (
            <div className="flex flex-col gap-2">
              {controller.error ? (
                <div
                  role="alert"
                  className="rise flex items-start justify-between gap-3 rounded-[12px] border border-danger/30 bg-danger/[0.08] px-4 py-3"
                >
                  <div className="flex min-w-0 items-start gap-2.5">
                    <AlertTriangle className="mt-[2px] h-4 w-4 shrink-0 text-danger" />
                    <div className="min-w-0 text-[12.5px] leading-relaxed">
                      <span className="font-medium text-danger">{errorTitle(controller.error.code)}</span>
                      <span className="ml-2 text-ink-dim">{controller.error.message}</span>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={controller.dismissError}
                    className="focus-ring mt-0.5 grid h-6 w-6 shrink-0 place-items-center rounded-md text-danger/80 transition-colors hover:bg-danger/15 hover:text-danger"
                    aria-label="Dismiss error"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </div>
              ) : null}

              {controller.notice ? (
                <div className="rise flex items-start justify-between gap-3 rounded-[12px] border border-info/25 bg-info/[0.07] px-4 py-3">
                  <div className="flex min-w-0 items-start gap-2.5">
                    <Info className="mt-[2px] h-4 w-4 shrink-0 text-info" />
                    <div className="min-w-0 text-[12.5px] leading-relaxed text-ink-dim">{controller.notice}</div>
                  </div>
                  <button
                    type="button"
                    onClick={controller.dismissNotice}
                    className="focus-ring mt-0.5 grid h-6 w-6 shrink-0 place-items-center rounded-md text-ink-faint transition-colors hover:bg-ink/[0.06] hover:text-ink"
                    aria-label="Dismiss notice"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </div>
              ) : null}
            </div>
          )}

          {view === "overview" ? (
            <Overview profile={profile} controller={controller} onOpenConnect={openConnect} usbOutput={usbOutput} openEq={() => setView("equalizer")} />
          ) : (
            <div key={view} className="rise flex-1">
              {view === "noise" ? <NoiseControl controller={controller} /> : null}
              {view === "equalizer" ? <Equalizer controller={controller} wired={wired} /> : null}
              {view === "audio" ? <Audio controller={controller} /> : null}
              {view === "device" ? <DeviceSettings controller={controller} /> : null}
              {view === "about" ? <About controller={controller} /> : null}
            </div>
          )}
        </main>

        <ConnectPanel
          open={connectOpen}
          onClose={closeConnect}
          controller={controller}
          includeSimulator={includeSimulator}
          onIncludeSimulatorChange={setIncludeSimulator}
        />
      </div>
    </TooltipProvider>
  );
}

function errorTitle(code: string): string {
  switch (code) {
    case "not_connected":
      return "Not connected";
    case "timeout":
      return "Device did not answer";
    case "busy":
      return "Busy";
    case "not_in_desktop_shell":
      return "Desktop shell required";
    case "unsupported_mode":
      return "Unsupported value";
    case "permission_denied":
    case "bluetooth_disabled":
    case "adapter_unavailable":
      return "Bluetooth unavailable";
    default:
      return "Request failed";
  }
}
