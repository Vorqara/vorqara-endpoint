import React from "react";
import {
  Activity,
  AlertTriangle,
  CheckCircle2,
  Clock,
  Cpu,
  Flame,
  Lock,
  Network,
  RotateCcw,
  Shield,
  ShieldCheck,
  ShieldQuestion,
} from "lucide-react";
import {
  CalculateHealthInput,
  Endpoint,
  EndpointHealth,
  FindingSeverity,
  HealthIntelligenceResult,
} from "@/lib/api";
import { isTelemetryStale } from "@/components/dashboard/devices/device-formatters";

export type TelemetryFreshness = "LIVE" | "STALE" | "UNAVAILABLE";

export interface CorrelatedEndpointTelemetry {
  endpoint: Endpoint;
  health: EndpointHealth | null;
  freshness: TelemetryFreshness;
}

export interface EndpointAnalysisRecord {
  endpoint: Endpoint;
  health: EndpointHealth;
  freshness: Exclude<TelemetryFreshness, "UNAVAILABLE">;
  result: HealthIntelligenceResult;
  analyzedAt: string;
}

export function getTelemetryFreshness(
  health: EndpointHealth | null,
): TelemetryFreshness {
  if (!health) return "UNAVAILABLE";
  return isTelemetryStale(health.lastCollected) ? "STALE" : "LIVE";
}

/**
 * Strictly maps an EndpointHealth record to the 12 fields accepted by
 * POST /api/health-intelligence/calculate (CalculateHealthDto), translating
 * Prisma's bitLockerEnabled to CalculateHealthDto's lowercase bitlockerEnabled.
 */
export function toCalculateHealthInput(
  health: EndpointHealth,
): CalculateHealthInput {
  return {
    cpuUsage: health.cpuUsage,
    memoryUsage: health.memoryUsage,
    diskUsage: health.diskUsage,
    uptimeSeconds: health.uptimeSeconds,
    defenderEnabled: health.defenderEnabled,
    firewallEnabled: health.firewallEnabled,
    bitlockerEnabled: health.bitLockerEnabled,
    secureBootEnabled: health.secureBootEnabled,
    tpmEnabled: health.tpmEnabled,
    agentRunning: health.agentRunning,
    networkConnected: health.networkConnected,
    pendingRestart: health.pendingRestart,
  };
}

export interface SecurityControlDescriptor {
  key: keyof Pick<
    EndpointHealth,
    | "defenderEnabled"
    | "firewallEnabled"
    | "bitLockerEnabled"
    | "secureBootEnabled"
    | "tpmEnabled"
    | "agentRunning"
    | "networkConnected"
    | "pendingRestart"
  >;
  label: string;
  shortLabel: string;
  description: string;
  icon: React.ComponentType<{ className?: string }>;
  invertMeaning?: boolean;
}

export const SECURITY_CONTROLS: SecurityControlDescriptor[] = [
  {
    key: "defenderEnabled",
    label: "Microsoft Defender",
    shortLabel: "Defender",
    description: "Real-time antivirus protection",
    icon: ShieldCheck,
  },
  {
    key: "firewallEnabled",
    label: "Windows Firewall",
    shortLabel: "Firewall",
    description: "Host network profiles",
    icon: Flame,
  },
  {
    key: "bitLockerEnabled",
    label: "BitLocker",
    shortLabel: "BitLocker",
    description: "OS volume disk encryption",
    icon: Lock,
  },
  {
    key: "secureBootEnabled",
    label: "Secure Boot",
    shortLabel: "Secure Boot",
    description: "UEFI boot verification",
    icon: Shield,
  },
  {
    key: "tpmEnabled",
    label: "TPM 2.0",
    shortLabel: "TPM 2.0",
    description: "Hardware root of trust",
    icon: Cpu,
  },
  {
    key: "agentRunning",
    label: "Agent Running",
    shortLabel: "Agent",
    description: "Vorqara endpoint service",
    icon: Activity,
  },
  {
    key: "networkConnected",
    label: "Network Connected",
    shortLabel: "Network",
    description: "Active transport connectivity",
    icon: Network,
  },
  {
    key: "pendingRestart",
    label: "Pending Restart",
    shortLabel: "Restart",
    description: "Pending OS reboot status",
    icon: RotateCcw,
    invertMeaning: true,
  },
];

export function SeverityBadge({ severity }: { severity: FindingSeverity }) {
  switch (severity) {
    case "CRITICAL":
      return (
        <span className="inline-flex items-center gap-1 rounded-full border border-rose-500/40 bg-rose-500/15 px-2.5 py-0.5 text-[10px] font-semibold text-rose-300">
          CRITICAL
        </span>
      );
    case "HIGH":
      return (
        <span className="inline-flex items-center gap-1 rounded-full border border-orange-500/40 bg-orange-500/15 px-2.5 py-0.5 text-[10px] font-semibold text-orange-300">
          HIGH
        </span>
      );
    case "MEDIUM":
      return (
        <span className="inline-flex items-center gap-1 rounded-full border border-amber-500/40 bg-amber-500/15 px-2.5 py-0.5 text-[10px] font-semibold text-amber-300">
          MEDIUM
        </span>
      );
    case "LOW":
    default:
      return (
        <span className="inline-flex items-center gap-1 rounded-full border border-[#2563EB]/40 bg-[#2563EB]/15 px-2.5 py-0.5 text-[10px] font-semibold text-[#60A5FA]">
          LOW
        </span>
      );
  }
}

export function FreshnessBadge({
  freshness,
}: {
  freshness: TelemetryFreshness;
}) {
  switch (freshness) {
    case "LIVE":
      return (
        <span className="inline-flex items-center gap-1 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2 py-0.5 text-[10px] font-medium text-emerald-300">
          <CheckCircle2 className="h-3 w-3" />
          Live
        </span>
      );
    case "STALE":
      return (
        <span className="inline-flex items-center gap-1 rounded-full border border-amber-500/30 bg-amber-500/10 px-2 py-0.5 text-[10px] font-medium text-amber-300">
          <Clock className="h-3 w-3" />
          Stale
        </span>
      );
    case "UNAVAILABLE":
    default:
      return (
        <span className="inline-flex items-center gap-1 rounded-full border border-slate-700 bg-slate-800 px-2 py-0.5 text-[10px] font-medium text-slate-400">
          <ShieldQuestion className="h-3 w-3" />
          Unavailable
        </span>
      );
  }
}

export function PriorityBadge({ priority }: { priority: number }) {
  if (priority === 1) {
    return (
      <span className="inline-flex items-center gap-1 rounded-full border border-rose-500/40 bg-rose-500/15 px-2 py-0.5 text-[10px] font-semibold text-rose-300">
        <AlertTriangle className="h-3 w-3" />
        Priority 1 (Immediate)
      </span>
    );
  }
  if (priority === 2) {
    return (
      <span className="inline-flex items-center rounded-full border border-amber-500/40 bg-amber-500/15 px-2 py-0.5 text-[10px] font-semibold text-amber-300">
        Priority 2 (High)
      </span>
    );
  }
  if (priority === 3) {
    return (
      <span className="inline-flex items-center rounded-full border border-[#2563EB]/40 bg-[#2563EB]/15 px-2 py-0.5 text-[10px] font-semibold text-[#60A5FA]">
        Priority 3 (Medium)
      </span>
    );
  }
  return (
    <span className="inline-flex items-center rounded-full border border-slate-700 bg-slate-800 px-2 py-0.5 text-[10px] font-semibold text-slate-300">
      Priority {priority} (Low)
    </span>
  );
}
