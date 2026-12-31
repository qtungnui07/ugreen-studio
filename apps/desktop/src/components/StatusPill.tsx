import { Loader2, Unplug, WifiOff, TriangleAlert } from "lucide-react";
import type { ConnectionStatus } from "@/lib/types";
import { Badge } from "@/components/ui/badge";

/** Connection badge. Text always reflects the backend phase, never optimism. */
export function StatusPill({ connection }: { connection: ConnectionStatus | undefined }) {
  if (!connection) {
    return (
      <Badge tone="neutral">
        <span className="h-1.5 w-1.5 rounded-full bg-ink-faint" />
        Starting…
      </Badge>
    );
  }
  switch (connection.phase) {
    case "connected":
      return connection.mock ? (
        <Badge tone="warn">
          <span className="h-1.5 w-1.5 rounded-full bg-warn" />
          Connected · Simulator
        </Badge>
      ) : (
        <Badge tone="accent">
          <span className="h-1.5 w-1.5 rounded-full bg-accent shadow-[0_0_8px_var(--color-accent)]" />
          Connected
        </Badge>
      );
    case "connecting":
      return (
        <Badge tone="info">
          <Loader2 className="h-3 w-3 animate-spin" />
          Connecting…
        </Badge>
      );
    case "reconnecting":
      return (
        <Badge tone="warn">
          <Loader2 className="h-3 w-3 animate-spin" />
          Reconnecting{connection.reconnectAttempt > 0 ? ` · try ${connection.reconnectAttempt}` : ""}
        </Badge>
      );
    case "error":
      return (
        <Badge tone="danger">
          <TriangleAlert className="h-3 w-3" />
          Connection error
        </Badge>
      );
    default:
      return (
        <Badge tone="neutral">
          <WifiOff className="h-3 w-3" />
          Disconnected
        </Badge>
      );
  }
}

export function DisconnectedIcon() {
  return <Unplug className="h-3.5 w-3.5" />;
}
