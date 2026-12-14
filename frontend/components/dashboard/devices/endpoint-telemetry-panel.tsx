"use client";

import React from "react";
import {
  Activity,
  AlertTriangle,
  CheckCircle2,
  Clock,
  Cpu,
  Flame,
  HardDrive,
  Lock,
  MemoryStick,
  Network,
  RefreshCw,
  RotateCcw,
  Shield,
  ShieldAlert,
  ShieldCheck,
  XCircle,
} from "lucide-react";
import { EndpointHealth } from "@/lib/api";
import {
  extractApiErrorMessage,
  formatDateTime,
  formatRelativeTime,
  formatUptime,
  isTelemetryStale,
} from "./device-formatters";

interface EndpointTelemetryPanelProps {
  health: EndpointHealth | null | undefined;
  isLoading: boolean;
  isFetching: boolean;
  error: unknown;
  onRetry: () => void;
}

function clampPercent(value: number | null | undefined): number {
  if (typeof value !== "number" || Number.isNaN(value)) return 0;
  return Math.max(0, Math.min(100, value));
}

function getUtilizationBarColor(percent: number): string {
  if (percent >= 90) return "bg-rose-500";
  if (percent >= 75) return "bg-amber-500";
  return "bg-[#2563EB]";
}

function getScoreBadgeClasses(score: number): string {
  if (score >= 80) {
    return "border-emerald-500/30 bg-emerald-500/10 text-emerald-400";
  }
  if (score >= 60) {
    return "border-amber-500/30 bg-amber-500/10 text-amber-400";
  }
  return "border-rose-500/30 bg-rose-500/10 text-rose-400";
}

interface PostureItemConfig {
  label: string;
  description: string;
  value: boolean | null;
  icon: React.ComponentType<{ className?: string }>;
  invertMeaning?: boolean;
}

export function EndpointTelemetryPanel({
  health,
  isLoading,
  isFetching,
  error,
  onRetry,
}: EndpointTelemetryPanelProps) {
  if (isLoading) {
    return (
      <div className="space-y-6">
        <div className="rounded-xl border border-slate-800 bg-[#0F172A] p-6 animate-pulse">
          <div className="h-4 w-48 rounded bg-slate-800" />
          <div className="mt-5 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {[1, 2, 3, 4].map((i) => (
              <div key={i} className="h-24 rounded-lg bg-slate-900" />
            ))}
          </div>
        </div>
        <div className="rounded-xl border border-slate-800 bg-[#0F172A] p-6 animate-pulse">
          <div className="h-4 w-40 rounded bg-slate-800" />
          <div className="mt-5 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {[1, 2, 3, 4, 5, 6, 7, 8].map((i) => (
              <div key={i} className="h-20 rounded-lg bg-slate-900" />
            ))}
          </div>
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <div className="flex flex-col gap-3 rounded-xl border border-rose-900/50 bg-rose-950/30 p-5 text-xs text-rose-300 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center gap-3">
          <AlertTriangle className="h-4 w-4 shrink-0 text-rose-400" />
          <span>
            {extractApiErrorMessage(
              error,
              "Unable to load endpoint health telemetry.",
            )}
          </span>
        </div>
        <button
          type="button"
          onClick={onRetry}
          className="self-start rounded-lg bg-rose-900/40 px-3 py-1.5 text-xs font-medium text-rose-200 transition hover:bg-rose-900/60 sm:self-auto"
        >
          Retry
        </button>
      </div>
    );
  }

  const telemetryAvailable = Boolean(health);
  const stale = health ? isTelemetryStale(health.lastCollected) : false;

  const postureItems: PostureItemConfig[] = [
    {
      label: "Windows Defender",
      description: "Real-time protection",
      value: health ? health.defenderEnabled : null,
      icon: ShieldCheck,
    },
    {
      label: "Windows Firewall",
      description: "Host network profiles",
      value: health ? health.firewallEnabled : null,
      icon: Flame,
    },
    {
      label: "BitLocker",
      description: "Drive encryption",
      value: health ? health.bitLockerEnabled : null,
      icon: Lock,
    },
    {
      label: "Secure Boot",
      description: "UEFI boot integrity",
      value: health ? health.secureBootEnabled : null,
      icon: Shield,
    },
    {
      label: "TPM 2.0",
      description: "Hardware root of trust",
      value: health ? health.tpmEnabled : null,
      icon: Cpu,
    },
    {
      label: "Agent Running",
      description: "Vorqara service state",
      value: health ? health.agentRunning : null,
      icon: Activity,
    },
    {
      label: "Network Connected",
      description: "Active transport link",
      value: health ? health.networkConnected : null,
      icon: Network,
    },
    {
      label: "Pending Restart",
      description: "OS reboot requirement",
      value: health ? health.pendingRestart : null,
      icon: RotateCcw,
      invertMeaning: true,
    },
  ];

  return (
    <div className="space-y-6">
      {/* ===================================================================
          HARDWARE & HEALTH TELEMETRY
      =================================================================== */}
      <section className="rounded-xl border border-slate-800 bg-[#0F172A] p-6 shadow-xl">
        <div className="flex flex-col gap-3 border-b border-slate-800/80 pb-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <div className="flex items-center gap-2">
              <Activity className="h-4 w-4 text-[#60A5FA]" />
              <h2 className="text-sm font-semibold text-white">
                Hardware &amp; Health Telemetry
              </h2>
              {telemetryAvailable && (
                <span
                  className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-medium ${
                    stale
                      ? "border-amber-500/30 bg-amber-500/10 text-amber-300"
                      : "border-emerald-500/30 bg-emerald-500/10 text-emerald-300"
                  }`}
                >
                  {stale ? "Stale Telemetry" : "Fresh Telemetry"}
                </span>
              )}
              {!telemetryAvailable && (
                <span className="inline-flex items-center gap-1 rounded-full border border-slate-700 bg-slate-800 px-2 py-0.5 text-[10px] font-medium text-slate-400">
                  Unavailable
                </span>
              )}
            </div>
            <p className="mt-0.5 text-xs text-slate-400">
              System resource utilization, uptime, and computed endpoint scores.
            </p>
          </div>

          <div className="flex items-center gap-3 text-xs text-slate-400">
            <div
              className="flex items-center gap-1.5"
              title={health ? formatDateTime(health.lastCollected) : undefined}
            >
              <Clock className="h-3.5 w-3.5 text-slate-500" />
              <span>
                Last collected:{" "}
                <strong className="font-medium text-slate-200">
                  {health ? formatRelativeTime(health.lastCollected) : "Never"}
                </strong>
              </span>
            </div>
            <button
              type="button"
              onClick={onRetry}
              disabled={isFetching}
              aria-label="Refresh health telemetry"
              className="rounded-lg border border-slate-800 bg-slate-900 p-1.5 text-slate-400 transition hover:bg-slate-800 hover:text-white disabled:opacity-50"
            >
              <RefreshCw
                className={`h-3.5 w-3.5 ${isFetching ? "animate-spin" : ""}`}
              />
            </button>
          </div>
        </div>

        {/* Stale Telemetry Warning Banner */}
        {health && stale && (
          <div className="mt-4 flex items-start gap-2.5 rounded-lg border border-amber-500/30 bg-amber-500/10 p-3 text-xs text-amber-200">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-400" />
            <div>
              <span className="font-semibold text-amber-300">
                Telemetry data is stale.
              </span>{" "}
              Last snapshot was collected{" "}
              <span className="font-medium">
                {formatRelativeTime(health.lastCollected)}
              </span>{" "}
              ({formatDateTime(health.lastCollected)}). Values below reflect the most recent reported state rather than current live utilization.
            </div>
          </div>
        )}

        {/* Unavailable Telemetry Empty State (Distinguished from 0%) */}
        {!health ? (
          <div className="mt-5 rounded-xl border border-dashed border-slate-800 bg-slate-900/40 p-8 text-center">
            <Activity className="mx-auto h-7 w-7 text-slate-500" />
            <h3 className="mt-3 text-xs font-semibold text-slate-200">
              Health Telemetry Unavailable
            </h3>
            <p className="mx-auto mt-1 max-w-md text-[11px] text-slate-400">
              This endpoint has not submitted any health telemetry records yet. Resource utilization and posture metrics remain unavailable until the Windows agent completes its telemetry cycle.
            </p>
          </div>
        ) : (
          <div className="mt-5 space-y-5">
            {/* Scores & Uptime Summary */}
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
              {/* Health Score */}
              <div className="flex items-center gap-4 rounded-xl border border-slate-800 bg-slate-900/60 p-4">
                <div
                  className={`flex h-12 w-12 shrink-0 items-center justify-center rounded-xl border text-lg font-bold ${getScoreBadgeClasses(
                    health.healthScore,
                  )}`}
                >
                  {health.healthScore}
                </div>
                <div>
                  <div className="text-xs font-semibold text-white">
                    Health Score
                  </div>
                  <div className="text-[11px] text-slate-400">
                    Out of 100 • Resource posture
                  </div>
                </div>
              </div>

              {/* Security Score */}
              <div className="flex items-center gap-4 rounded-xl border border-slate-800 bg-slate-900/60 p-4">
                <div
                  className={`flex h-12 w-12 shrink-0 items-center justify-center rounded-xl border text-lg font-bold ${
                    health.securityScore >= 80
                      ? "border-[#2563EB]/40 bg-[#2563EB]/15 text-[#60A5FA]"
                      : getScoreBadgeClasses(health.securityScore)
                  }`}
                >
                  {health.securityScore}
                </div>
                <div>
                  <div className="text-xs font-semibold text-white">
                    Security Score
                  </div>
                  <div className="text-[11px] text-slate-400">
                    Out of 100 • Controls posture
                  </div>
                </div>
              </div>

              {/* System Uptime */}
              <div className="flex items-center gap-4 rounded-xl border border-slate-800 bg-slate-900/60 p-4">
                <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl border border-slate-700 bg-slate-800/80 text-[#60A5FA]">
                  <Clock className="h-5 w-5" />
                </div>
                <div className="min-w-0">
                  <div className="text-xs font-semibold text-white">
                    System Uptime
                  </div>
                  <div
                    className="truncate text-sm font-bold text-slate-100"
                    title={`${health.uptimeSeconds} seconds`}
                  >
                    {formatUptime(health.uptimeSeconds)}
                  </div>
                </div>
              </div>
            </div>

            {/* CPU / Memory / Disk Gauges */}
            <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
              {[
                {
                  label: "CPU Utilization",
                  value: health.cpuUsage,
                  icon: Cpu,
                },
                {
                  label: "Memory Utilization",
                  value: health.memoryUsage,
                  icon: MemoryStick,
                },
                {
                  label: "Disk Utilization",
                  value: health.diskUsage,
                  icon: HardDrive,
                },
              ].map((metric) => {
                const Icon = metric.icon;
                const percent = clampPercent(metric.value);

                return (
                  <div
                    key={metric.label}
                    className="rounded-xl border border-slate-800 bg-slate-900/50 p-4"
                  >
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-2 text-xs font-medium text-slate-300">
                        <Icon className="h-3.5 w-3.5 text-[#60A5FA]" />
                        <span>{metric.label}</span>
                      </div>
                      <span className="font-mono text-sm font-bold text-white">
                        {percent.toFixed(1)}%
                      </span>
                    </div>

                    <div
                      className="mt-3 h-2 w-full overflow-hidden rounded-full bg-slate-800"
                      role="progressbar"
                      aria-valuenow={Math.round(percent)}
                      aria-valuemin={0}
                      aria-valuemax={100}
                      aria-label={metric.label}
                    >
                      <div
                        className={`h-full rounded-full transition-all duration-300 ${getUtilizationBarColor(
                          percent,
                        )}`}
                        style={{ width: `${percent}%` }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </section>

      {/* ===================================================================
          SECURITY POSTURE CONTROLS
      =================================================================== */}
      <section className="rounded-xl border border-slate-800 bg-[#0F172A] p-6 shadow-xl">
        <div className="flex flex-col gap-1 border-b border-slate-800/80 pb-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <div className="flex items-center gap-2">
              <ShieldAlert className="h-4 w-4 text-[#60A5FA]" />
              <h2 className="text-sm font-semibold text-white">
                Security &amp; Runtime Posture
              </h2>
            </div>
            <p className="mt-0.5 text-xs text-slate-400">
              Endpoint protection, hardware security controls, and service state.
            </p>
          </div>
          {health && stale && (
            <span className="text-[11px] font-medium text-amber-300">
              Showing last reported state ({formatRelativeTime(health.lastCollected)})
            </span>
          )}
        </div>

        <div className="mt-5 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {postureItems.map((item) => {
            const Icon = item.icon;
            const isUnavailable = item.value === null;

            let statusLabel = "Unavailable";
            let badgeClass =
              "border-slate-700 bg-slate-800/80 text-slate-400";
            let StatusIcon = AlertTriangle;

            if (!isUnavailable) {
              if (item.invertMeaning) {
                if (item.value) {
                  statusLabel = stale ? "Restart Req. (Stale)" : "Restart Required";
                  badgeClass =
                    "border-amber-500/30 bg-amber-500/10 text-amber-300";
                  StatusIcon = AlertTriangle;
                } else {
                  statusLabel = stale ? "Clear (Stale)" : "No Restart Pending";
                  badgeClass = stale
                    ? "border-amber-500/20 bg-amber-500/5 text-amber-200"
                    : "border-emerald-500/30 bg-emerald-500/10 text-emerald-400";
                  StatusIcon = CheckCircle2;
                }
              } else if (item.value) {
                statusLabel = stale ? "Enabled (Stale)" : "Enabled";
                badgeClass = stale
                  ? "border-amber-500/25 bg-amber-500/10 text-amber-200"
                  : "border-emerald-500/30 bg-emerald-500/10 text-emerald-400";
                StatusIcon = CheckCircle2;
              } else {
                statusLabel = stale ? "Disabled (Stale)" : "Disabled";
                badgeClass =
                  "border-rose-500/30 bg-rose-500/10 text-rose-400";
                StatusIcon = XCircle;
              }
            }

            return (
              <div
                key={item.label}
                className="flex flex-col justify-between rounded-xl border border-slate-800 bg-slate-900/50 p-3.5"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Icon className="h-4 w-4 shrink-0 text-[#60A5FA]" />
                    <span className="text-xs font-semibold text-white">
                      {item.label}
                    </span>
                  </div>
                </div>

                <div className="mt-1 text-[11px] text-slate-400">
                  {item.description}
                </div>

                <div className="mt-3">
                  <span
                    className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[10px] font-medium ${badgeClass}`}
                  >
                    <StatusIcon className="h-3 w-3" />
                    <span>{statusLabel}</span>
                  </span>
                </div>
              </div>
            );
          })}
        </div>
      </section>
    </div>
  );
}
