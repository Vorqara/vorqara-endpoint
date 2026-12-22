import React from "react";
import { EndpointStatus, OperatingSystem } from "@/lib/api";

export const TELEMETRY_STALE_THRESHOLD_MS = 5 * 60 * 1000;

export function formatRelativeTime(dateInput: string | null | undefined): string {
  if (!dateInput) return "Never";
  const date = new Date(dateInput);
  if (Number.isNaN(date.getTime())) return "Unknown";

  const diffMs = Date.now() - date.getTime();
  if (diffMs < 0) return "Just now";

  const seconds = Math.floor(diffMs / 1000);
  if (seconds < 60) return "Just now";

  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return `${minutes}m ago`;

  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h ago`;

  const days = Math.floor(hours / 24);
  if (days < 30) return `${days}d ago`;

  return date.toLocaleDateString();
}

export function formatDateTime(dateInput: string | null | undefined): string {
  if (!dateInput) return "—";
  const date = new Date(dateInput);
  if (Number.isNaN(date.getTime())) return "—";

  return date.toLocaleString(undefined, {
    year: "numeric",
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  });
}

export function formatUptime(uptimeSeconds: number | null | undefined): string {
  if (typeof uptimeSeconds !== "number" || Number.isNaN(uptimeSeconds) || uptimeSeconds < 0) {
    return "Unavailable";
  }

  const totalSeconds = Math.floor(uptimeSeconds);
  const days = Math.floor(totalSeconds / 86400);
  const hours = Math.floor((totalSeconds % 86400) / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;

  if (days > 0) return `${days}d ${hours}h ${minutes}m`;
  if (hours > 0) return `${hours}h ${minutes}m ${seconds}s`;
  if (minutes > 0) return `${minutes}m ${seconds}s`;
  return `${seconds}s`;
}

export function isTelemetryStale(lastCollected: string | null | undefined): boolean {
  if (!lastCollected) return true;
  const collectedMs = new Date(lastCollected).getTime();
  if (Number.isNaN(collectedMs)) return true;
  return Date.now() - collectedMs > TELEMETRY_STALE_THRESHOLD_MS;
}

export function formatOsLabel(os: OperatingSystem): string {
  switch (os) {
    case "WINDOWS":
      return "Windows";
    case "LINUX":
      return "Linux";
    case "MACOS":
      return "macOS";
    default:
      return os;
  }
}

export function extractApiErrorMessage(err: unknown, fallback: string): string {
  if (
    err &&
    typeof err === "object" &&
    "response" in err &&
    (err as { response?: { data?: { message?: string | string[] } } }).response?.data?.message
  ) {
    const msg = (err as { response: { data: { message: string | string[] } } }).response.data
      .message;
    return Array.isArray(msg) ? msg.join(", ") : msg;
  }

  if (err instanceof Error && err.message) {
    return err.message;
  }

  return fallback;
}

export function EndpointStatusBadge({ status }: { status: EndpointStatus }) {
  switch (status) {
    case "ONLINE":
      return (
        <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-0.5 text-[11px] font-medium text-emerald-400">
          <span className="relative flex h-1.5 w-1.5">
            <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400 opacity-75" />
            <span className="relative inline-flex h-1.5 w-1.5 rounded-full bg-emerald-400" />
          </span>
          Online
        </span>
      );
    case "OFFLINE":
      return (
        <span className="inline-flex items-center gap-1.5 rounded-full border border-slate-700 bg-slate-800/80 px-2.5 py-0.5 text-[11px] font-medium text-slate-300">
          <span className="h-1.5 w-1.5 rounded-full bg-slate-400" />
          Offline
        </span>
      );
    case "ISOLATED":
      return (
        <span className="inline-flex items-center gap-1.5 rounded-full border border-amber-500/30 bg-amber-500/10 px-2.5 py-0.5 text-[11px] font-medium text-amber-400">
          <span className="h-1.5 w-1.5 rounded-full bg-amber-400" />
          Marked isolated (unverified)
        </span>
      );
    case "QUARANTINED":
      return (
        <span className="inline-flex items-center gap-1.5 rounded-full border border-rose-500/30 bg-rose-500/10 px-2.5 py-0.5 text-[11px] font-medium text-rose-400">
          <span className="h-1.5 w-1.5 rounded-full bg-rose-400" />
          Marked quarantined (unverified)
        </span>
      );
    case "RETIRED":
      return (
        <span className="inline-flex items-center gap-1.5 rounded-full border border-slate-800 bg-slate-900 px-2.5 py-0.5 text-[11px] font-medium text-slate-400">
          <span className="h-1.5 w-1.5 rounded-full bg-slate-500" />
          Retired
        </span>
      );
    default:
      return (
        <span className="inline-flex items-center gap-1.5 rounded-full border border-slate-700 bg-slate-800 px-2.5 py-0.5 text-[11px] font-medium text-slate-300">
          {status}
        </span>
      );
  }
}
