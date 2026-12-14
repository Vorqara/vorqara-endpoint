import React from "react";
import { Ban, CheckCircle2, Clock, XCircle } from "lucide-react";
import { EnrollmentToken } from "@/lib/api";

export type ComputedTokenStatus =
  | "ACTIVE"
  | "CONSUMED"
  | "EXPIRED"
  | "REVOKED";

export function getTokenStatus(token: EnrollmentToken): ComputedTokenStatus {
  if (token.revokedAt) {
    return "REVOKED";
  }

  if (token.usedCount >= token.maxUses) {
    return "CONSUMED";
  }

  const expiresAtMs = new Date(token.expiresAt).getTime();
  if (!Number.isNaN(expiresAtMs) && expiresAtMs <= Date.now()) {
    return "EXPIRED";
  }

  if (!token.isActive) {
    return "REVOKED";
  }

  return "ACTIVE";
}

export function formatExpiryCountdown(expiresAt: string): string {
  const targetMs = new Date(expiresAt).getTime();
  if (Number.isNaN(targetMs)) return "Unknown";

  const diffMs = targetMs - Date.now();
  if (diffMs <= 0) {
    const agoDays = Math.floor(Math.abs(diffMs) / (1000 * 60 * 60 * 24));
    if (agoDays > 0) return `Expired ${agoDays}d ago`;
    const agoHours = Math.floor(Math.abs(diffMs) / (1000 * 60 * 60));
    if (agoHours > 0) return `Expired ${agoHours}h ago`;
    return "Expired";
  }

  const days = Math.floor(diffMs / (1000 * 60 * 60 * 24));
  if (days >= 1) return `In ${days} day${days === 1 ? "" : "s"}`;

  const hours = Math.floor(diffMs / (1000 * 60 * 60));
  if (hours >= 1) return `In ${hours}h`;

  const minutes = Math.max(1, Math.floor(diffMs / (1000 * 60)));
  return `In ${minutes}m`;
}

export function TokenStatusBadge({ status }: { status: ComputedTokenStatus }) {
  switch (status) {
    case "ACTIVE":
      return (
        <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-0.5 text-[11px] font-medium text-emerald-400">
          <span className="relative flex h-1.5 w-1.5">
            <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400 opacity-75" />
            <span className="relative inline-flex h-1.5 w-1.5 rounded-full bg-emerald-400" />
          </span>
          Active
        </span>
      );
    case "CONSUMED":
      return (
        <span className="inline-flex items-center gap-1.5 rounded-full border border-[#2563EB]/40 bg-[#2563EB]/15 px-2.5 py-0.5 text-[11px] font-medium text-[#60A5FA]">
          <CheckCircle2 className="h-3 w-3" />
          Consumed
        </span>
      );
    case "EXPIRED":
      return (
        <span className="inline-flex items-center gap-1.5 rounded-full border border-amber-500/30 bg-amber-500/10 px-2.5 py-0.5 text-[11px] font-medium text-amber-300">
          <Clock className="h-3 w-3" />
          Expired
        </span>
      );
    case "REVOKED":
      return (
        <span className="inline-flex items-center gap-1.5 rounded-full border border-rose-500/30 bg-rose-500/10 px-2.5 py-0.5 text-[11px] font-medium text-rose-400">
          <Ban className="h-3 w-3" />
          Revoked
        </span>
      );
    default:
      return (
        <span className="inline-flex items-center gap-1.5 rounded-full border border-slate-700 bg-slate-800 px-2.5 py-0.5 text-[11px] font-medium text-slate-300">
          <XCircle className="h-3 w-3" />
          {status}
        </span>
      );
  }
}
