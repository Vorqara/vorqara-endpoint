"use client";

import React from "react";
import Link from "next/link";
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  Shield,
  ShieldQuestion,
  XCircle,
} from "lucide-react";
import {
  formatDateTime,
  formatRelativeTime,
} from "@/components/dashboard/devices/device-formatters";
import {
  CorrelatedEndpointTelemetry,
  FreshnessBadge,
  SECURITY_CONTROLS,
  SecurityControlDescriptor,
} from "./security-utils";

interface SecurityControlsMatrixProps {
  correlatedEndpoints: CorrelatedEndpointTelemetry[];
}

function ControlCellBadge({
  control,
  correlated,
}: {
  control: SecurityControlDescriptor;
  correlated: CorrelatedEndpointTelemetry;
}) {
  if (!correlated.health || correlated.freshness === "UNAVAILABLE") {
    return (
      <span
        className="inline-flex items-center gap-1 rounded border border-slate-800 bg-slate-900 px-1.5 py-0.5 text-[10px] text-slate-500"
        title="No health telemetry recorded"
      >
        <ShieldQuestion className="h-3 w-3" />
        <span>Unavail.</span>
      </span>
    );
  }

  const rawValue = correlated.health[control.key];
  if (rawValue === null) {
    return (
      <span
        className="inline-flex items-center gap-1 rounded border border-slate-700 bg-slate-900 px-1.5 py-0.5 text-[10px] text-slate-400"
        title="Collection unsupported or not available"
      >
        <ShieldQuestion className="h-3 w-3" />
        <span>Unknown</span>
      </span>
    );
  }
  const isStale = correlated.freshness === "STALE";
  const isPositive = control.invertMeaning ? !rawValue : rawValue;

  if (isStale) {
    return (
      <span
        className={`inline-flex items-center gap-1 rounded border px-1.5 py-0.5 text-[10px] font-medium ${
          isPositive
            ? "border-amber-500/25 bg-amber-500/10 text-amber-200"
            : "border-rose-500/30 bg-rose-500/10 text-rose-300"
        }`}
        title={`Stale telemetry (${formatDateTime(correlated.health.lastCollected)})`}
      >
        <Clock className="h-3 w-3 text-amber-400" />
        <span>
          {control.invertMeaning
            ? rawValue
              ? "Restart (Stale)"
              : "Clear (Stale)"
            : rawValue
            ? "On (Stale)"
            : "Off (Stale)"}
        </span>
      </span>
    );
  }

  if (isPositive) {
    return (
      <span className="inline-flex items-center gap-1 rounded border border-emerald-500/30 bg-emerald-500/10 px-1.5 py-0.5 text-[10px] font-medium text-emerald-300">
        <CheckCircle2 className="h-3 w-3" />
        <span>{control.invertMeaning ? "Clear" : "Enabled"}</span>
      </span>
    );
  }

  return (
    <span
      className={`inline-flex items-center gap-1 rounded border px-1.5 py-0.5 text-[10px] font-medium ${
        control.invertMeaning
          ? "border-amber-500/30 bg-amber-500/10 text-amber-300"
          : "border-rose-500/30 bg-rose-500/10 text-rose-300"
      }`}
    >
      {control.invertMeaning ? (
        <AlertTriangle className="h-3 w-3" />
      ) : (
        <XCircle className="h-3 w-3" />
      )}
      <span>{control.invertMeaning ? "Restart Req." : "Disabled"}</span>
    </span>
  );
}

export function SecurityControlsMatrix({
  correlatedEndpoints,
}: SecurityControlsMatrixProps) {
  const totalEndpoints = correlatedEndpoints.length;

  return (
    <section className="rounded-xl border border-slate-800 bg-[#0F172A] p-6 shadow-xl">
      <div className="flex flex-col gap-1 border-b border-slate-800/80 pb-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <div className="flex items-center gap-2">
            <Shield className="h-4 w-4 text-[#60A5FA]" />
            <h2 className="text-sm font-semibold text-white">
              Security Posture &amp; Controls Matrix
            </h2>
          </div>
          <p className="mt-0.5 text-xs text-slate-400">
            Status across all 8 endpoint controls, strictly separating live, stale (&gt;5 min), and unavailable telemetry.
          </p>
        </div>

        <div className="text-[11px] text-slate-400">
          Fleet coverage:{" "}
          <span className="font-semibold text-slate-200">{totalEndpoints}</span>{" "}
          enrolled endpoint{totalEndpoints === 1 ? "" : "s"}
        </div>
      </div>

      {/* 8-Control Fleet Breakdown Summary */}
      <div className="mt-5 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {SECURITY_CONTROLS.map((control) => {
          const Icon = control.icon;

          let liveCompliant = 0;
          let liveNonCompliant = 0;
          let staleCount = 0;
          let unavailableCount = 0;

          for (const item of correlatedEndpoints) {
            if (!item.health || item.freshness === "UNAVAILABLE") {
              unavailableCount += 1;
              continue;
            }
            const raw = item.health[control.key];
            if (raw === null) {
              unavailableCount += 1;
              continue;
            }
            if (item.freshness === "STALE") {
              staleCount += 1;
              continue;
            }

            const compliant = control.invertMeaning ? !raw : raw;
            if (compliant) liveCompliant += 1;
            else liveNonCompliant += 1;
          }

          return (
            <div
              key={control.key}
              className="rounded-xl border border-slate-800 bg-slate-900/50 p-3.5"
            >
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Icon className="h-4 w-4 shrink-0 text-[#60A5FA]" />
                  <span className="text-xs font-semibold text-white">
                    {control.label}
                  </span>
                </div>
              </div>

              <div className="mt-1 text-[10px] text-slate-400">
                {control.description}
              </div>

              <div className="mt-3 grid grid-cols-2 gap-1.5 text-[10px]">
                <div className="rounded bg-emerald-500/10 px-2 py-1 text-emerald-300">
                  {control.invertMeaning ? "Clear" : "Enabled"}:{" "}
                  <strong className="font-semibold">{liveCompliant}</strong>
                </div>
                <div className="rounded bg-rose-500/10 px-2 py-1 text-rose-300">
                  {control.invertMeaning ? "Pending" : "Disabled"}:{" "}
                  <strong className="font-semibold">{liveNonCompliant}</strong>
                </div>
                <div className="rounded bg-amber-500/10 px-2 py-1 text-amber-300">
                  Stale: <strong className="font-semibold">{staleCount}</strong>
                </div>
                <div className="rounded bg-slate-800/80 px-2 py-1 text-slate-400">
                  Unavail.:{" "}
                  <strong className="font-semibold">{unavailableCount}</strong>
                </div>
              </div>
            </div>
          );
        })}
      </div>

      {/* Per-Endpoint Posture Matrix Table */}
      {totalEndpoints > 0 && (
        <div className="mt-6 overflow-hidden rounded-xl border border-slate-800/90 bg-[#0B1120]">
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left">
              <thead>
                <tr className="border-b border-slate-800 bg-slate-900/80 text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                  <th className="px-4 py-3">Endpoint</th>
                  <th className="px-3 py-3">Telemetry</th>
                  {SECURITY_CONTROLS.map((ctrl) => (
                    <th key={ctrl.key} className="px-2.5 py-3 text-center">
                      {ctrl.shortLabel}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/80 text-xs">
                {correlatedEndpoints.map((correlated) => (
                  <tr
                    key={correlated.endpoint.id}
                    className="transition hover:bg-slate-900/50"
                  >
                    <td className="whitespace-nowrap px-4 py-3">
                      <Link
                        href={`/dashboard/devices/${correlated.endpoint.id}`}
                        className="font-semibold text-white hover:text-[#60A5FA]"
                      >
                        {correlated.endpoint.hostname}
                      </Link>
                      <div className="text-[10px] text-slate-500">
                        {correlated.endpoint.status}
                      </div>
                    </td>

                    <td className="whitespace-nowrap px-3 py-3">
                      <div className="space-y-0.5">
                        <FreshnessBadge freshness={correlated.freshness} />
                        <div className="text-[10px] text-slate-500">
                          {correlated.health
                            ? formatRelativeTime(correlated.health.lastCollected)
                            : "No record"}
                        </div>
                      </div>
                    </td>

                    {SECURITY_CONTROLS.map((ctrl) => (
                      <td
                        key={ctrl.key}
                        className="whitespace-nowrap px-2.5 py-3 text-center"
                      >
                        <ControlCellBadge
                          control={ctrl}
                          correlated={correlated}
                        />
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </section>
  );
}
