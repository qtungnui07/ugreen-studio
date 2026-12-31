import { useCallback, useEffect, useState } from "react";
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

export default function App() {
  const controller = useDevice();
  const [view, setView] = useState<ViewId>("overview");
  const [connectOpen, setConnectOpen] = useState(false);
  const [includeSimulator, setIncludeSimulator] = useState(false);

  const openConnect = useCallback(() => setConnectOpen(true), []);
  const closeConnect = useCallback(() => setConnectOpen(false), []);

  // Game mode shifts the whole accent palette to violet (design behaviour).
  const gameActive = controller.connected && Boolean(controller.snapshot?.state?.audio.gameMode);
  useEffect(() => {
    const root = document.documentElement;
    if (gameActive) root.setAttribute("data-game", "");
    else root.removeAttribute("data-game");
    return () => root.removeAttribute("data-game");
  }, [gameActive]);

  return (
    <TooltipProvider delayDuration={250}>
      <div className="app-bg h-full overflow-y-auto text-ink">
        <main className="mx-auto flex min-h-full w-full max-w-[1100px] flex-col gap-3 p-5 lg:has-[.sky-stage]:max-w-[1600px]">
          <NavStrip current={view} onNavigate={setView} onOpenConnect={openConnect} controller={controller} />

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
            <Overview controller={controller} onOpenConnect={openConnect} />
          ) : (
            <div key={view} className="rise flex-1">
              {view === "noise" ? <NoiseControl controller={controller} /> : null}
              {view === "equalizer" ? <Equalizer controller={controller} /> : null}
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
