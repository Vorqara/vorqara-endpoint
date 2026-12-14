"use client";

import React, { useMemo, useState } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  CheckCircle2,
  ChevronRight,
  Clock,
  Info,
  Play,
  Search,
  ShieldAlert,
  Sparkles,
  Wrench,
  X,
} from "lucide-react";
import { FindingSeverity } from "@/lib/api";
import {
  formatDateTime,
  formatRelativeTime,
} from "@/components/dashboard/devices/device-formatters";
import {
  EndpointAnalysisRecord,
  FreshnessBadge,
  PriorityBadge,
  SeverityBadge,
} from "./security-utils";

interface SecurityFindingsPanelProps {
  analysisRecords: EndpointAnalysisRecord[];
  hasAnalyzed: boolean;
  isAnalyzing: boolean;
  eligibleCount: number;
  lastAnalyzedAt: string | null;
  onRunAnalysis: () => void;
}

type SeverityFilter = "ALL" | FindingSeverity;

const SEVERITY_FILTERS: { value: SeverityFilter; label: string }[] = [
  { value: "ALL", label: "All" },
  { value: "CRITICAL", label: "Critical" },
  { value: "HIGH", label: "High" },
  { value: "MEDIUM", label: "Medium" },
  { value: "LOW", label: "Low" },
];

interface FlattenedFinding {
  key: string;
  endpointId: string;
  hostname: string;
  freshness: "LIVE" | "STALE";
  lastCollected: string;
  analyzedAt: string;
  severity: FindingSeverity;
  title: string;
  description: string;
}

interface GroupedRecommendation {
  key: string;
  priority: number;
  title: string;
  description: string;
  estimatedTime: string;
  businessImpact: string;
  endpoints: {
    id: string;
    hostname: string;
    freshness: "LIVE" | "STALE";
  }[];
}

const SEVERITY_ORDER: Record<FindingSeverity, number> = {
  CRITICAL: 0,
  HIGH: 1,
  MEDIUM: 2,
  LOW: 3,
};

export function SecurityFindingsPanel({
  analysisRecords,
  hasAnalyzed,
  isAnalyzing,
  eligibleCount,
  lastAnalyzedAt,
  onRunAnalysis,
}: SecurityFindingsPanelProps) {
  const [severityFilter, setSeverityFilter] = useState<SeverityFilter>("ALL");
  const [searchQuery, setSearchQuery] = useState("");

  // Flatten all findings from POST /api/health-intelligence/calculate responses
  const { allFindings, severityCounts, groupedRecommendations } =
    useMemo(() => {
      const counts: Record<SeverityFilter, number> = {
        ALL: 0,
        CRITICAL: 0,
        HIGH: 0,
        MEDIUM: 0,
        LOW: 0,
      };

      const flat: FlattenedFinding[] = [];
      const recMap = new Map<string, GroupedRecommendation>();

      for (const rec of analysisRecords) {
        for (let i = 0; i < rec.result.findings.length; i++) {
          const f = rec.result.findings[i];
          counts.ALL += 1;
          counts[f.severity] += 1;

          flat.push({
            key: `${rec.endpoint.id}-${i}-${f.title}`,
            endpointId: rec.endpoint.id,
            hostname: rec.endpoint.hostname,
            freshness: rec.freshness,
            lastCollected: rec.health.lastCollected,
            analyzedAt: rec.analyzedAt,
            severity: f.severity,
            title: f.title,
            description: f.description,
          });
        }

        for (const r of rec.result.recommendations) {
          const recKey = `${r.priority}::${r.title}`;
          const existing = recMap.get(recKey);
          if (existing) {
            if (!existing.endpoints.some((e) => e.id === rec.endpoint.id)) {
              existing.endpoints.push({
                id: rec.endpoint.id,
                hostname: rec.endpoint.hostname,
                freshness: rec.freshness,
              });
            }
          } else {
            recMap.set(recKey, {
              key: recKey,
              priority: r.priority,
              title: r.title,
              description: r.description,
              estimatedTime: r.estimatedTime,
              businessImpact: r.businessImpact,
              endpoints: [
                {
                  id: rec.endpoint.id,
                  hostname: rec.endpoint.hostname,
                  freshness: rec.freshness,
                },
              ],
            });
          }
        }
      }

      flat.sort(
        (a, b) => SEVERITY_ORDER[a.severity] - SEVERITY_ORDER[b.severity],
      );

      const sortedRecs = Array.from(recMap.values()).sort(
        (a, b) => a.priority - b.priority,
      );

      return {
        allFindings: flat,
        severityCounts: counts,
        groupedRecommendations: sortedRecs,
      };
    }, [analysisRecords]);

  const filteredFindings = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();

    return allFindings.filter((f) => {
      if (severityFilter !== "ALL" && f.severity !== severityFilter) {
        return false;
      }

      if (!query) return true;

      return (
        f.title.toLowerCase().includes(query) ||
        f.description.toLowerCase().includes(query) ||
        f.hostname.toLowerCase().includes(query)
      );
    });
  }, [allFindings, severityFilter, searchQuery]);

  // Pre-analysis prompt (since intelligence calculation is user-initiated and unpersisted)
  if (!hasAnalyzed) {
    return (
      <section className="rounded-xl border border-slate-800 bg-[#0F172A] p-8 text-center shadow-xl">
        <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl border border-[#2563EB]/30 bg-[#2563EB]/15 text-[#60A5FA]">
          <Sparkles className="h-6 w-6" />
        </div>
        <h2 className="mt-4 text-sm font-semibold text-white">
          On-Demand Security Intelligence Evaluation
        </h2>
        <p className="mx-auto mt-1.5 max-w-xl text-xs leading-relaxed text-slate-400">
          Security findings and remediation recommendations are evaluated deterministically via{" "}
          <code className="text-slate-300">POST /api/health-intelligence/calculate</code>{" "}
          from actual endpoint telemetry. Because the backend intelligence engine is stateless and does not persist historical findings, run an analysis to inspect current fleet findings.
        </p>

        <div className="mt-5">
          <button
            type="button"
            disabled={isAnalyzing || eligibleCount === 0}
            onClick={onRunAnalysis}
            className="inline-flex items-center gap-2 rounded-lg bg-[#2563EB] px-4 py-2 text-xs font-semibold text-white shadow-lg shadow-[#2563EB]/25 transition hover:bg-[#1D4ED8] disabled:cursor-not-allowed disabled:opacity-50"
          >
            <Play className="h-3.5 w-3.5" />
            <span>
              {eligibleCount === 0
                ? "No Endpoints With Telemetry Available"
                : `Run Security Analysis (${eligibleCount} Endpoint${
                    eligibleCount === 1 ? "" : "s"
                  })`}
            </span>
          </button>
        </div>
      </section>
    );
  }

  return (
    <div className="space-y-6">
      {/* ===================================================================
          1. VERIFIED RULE-BASED SECURITY FINDINGS
      =================================================================== */}
      <section className="rounded-xl border border-slate-800 bg-[#0F172A] p-6 shadow-xl">
        <div className="flex flex-col gap-3 border-b border-slate-800/80 pb-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <ShieldAlert className="h-4 w-4 text-[#60A5FA]" />
              <h2 className="text-sm font-semibold text-white">
                Security &amp; Health Findings
              </h2>
              <span className="rounded-full border border-slate-700 bg-slate-800 px-2 py-0.5 text-[10px] font-medium text-slate-300">
                Rule-Based Engine • Session Evaluation
              </span>
            </div>
            <p className="mt-0.5 text-xs text-slate-400">
              Verified findings computed from endpoint telemetry snapshots.
              {lastAnalyzedAt
                ? ` Evaluated ${formatRelativeTime(lastAnalyzedAt)}.`
                : ""}
            </p>
          </div>
        </div>

        {/* Unpersisted Scope Notice */}
        <div className="mt-4 flex items-start gap-2.5 rounded-lg border border-slate-800/80 bg-slate-900/40 p-3 text-[11px] text-slate-400">
          <Info className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#60A5FA]" />
          <span>
            Findings reflect the telemetry state at evaluation time and are not persisted as historical records by the backend. Stale telemetry findings are labeled explicitly with their original collection timestamp.
          </span>
        </div>

        {/* Filter Controls */}
        {allFindings.length > 0 && (
          <div className="mt-4 flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
            <div className="relative flex-1 lg:max-w-sm">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-500" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Filter by finding or hostname..."
                aria-label="Filter security findings"
                className="w-full rounded-lg border border-slate-800 bg-[#0B1120] py-1.5 pl-8 pr-8 text-xs text-slate-100 placeholder:text-slate-500 focus:border-[#2563EB] focus:outline-none"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery("")}
                  aria-label="Clear finding search"
                  className="absolute right-2 top-1/2 -translate-y-1/2 rounded p-0.5 text-slate-500 hover:text-slate-300"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              {SEVERITY_FILTERS.map((filter) => {
                const isActive = severityFilter === filter.value;
                return (
                  <button
                    key={filter.value}
                    type="button"
                    onClick={() => setSeverityFilter(filter.value)}
                    className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs font-medium transition ${
                      isActive
                        ? "border-[#2563EB] bg-[#2563EB]/20 text-[#60A5FA]"
                        : "border-slate-800 bg-slate-900/60 text-slate-400 hover:border-slate-700 hover:text-slate-200"
                    }`}
                  >
                    <span>{filter.label}</span>
                    <span
                      className={`rounded px-1 text-[10px] ${
                        isActive
                          ? "bg-[#2563EB]/30 text-blue-200"
                          : "bg-slate-800 text-slate-400"
                      }`}
                    >
                      {severityCounts[filter.value]}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* Findings List */}
        {allFindings.length === 0 ? (
          <div className="mt-5 rounded-xl border border-emerald-500/20 bg-emerald-500/5 p-8 text-center">
            <CheckCircle2 className="mx-auto h-7 w-7 text-emerald-400" />
            <h3 className="mt-2.5 text-xs font-semibold text-white">
              No Rule-Based Weaknesses Detected Across Analyzed Endpoints
            </h3>
            <p className="mx-auto mt-1 max-w-md text-[11px] text-slate-400">
              All analyzed endpoints with available telemetry passed the backend health and security thresholds.
            </p>
          </div>
        ) : filteredFindings.length === 0 ? (
          <div className="mt-5 rounded-xl border border-slate-800 bg-slate-900/40 p-7 text-center text-xs text-slate-400">
            No findings match the selected severity or search filter.
          </div>
        ) : (
          <div className="mt-5 space-y-2.5">
            {filteredFindings.map((finding) => (
              <div
                key={finding.key}
                className="flex flex-col gap-3 rounded-xl border border-slate-800 bg-slate-900/50 p-4 sm:flex-row sm:items-center sm:justify-between"
              >
                <div className="min-w-0 space-y-1.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <SeverityBadge severity={finding.severity} />
                    <span className="text-xs font-semibold text-white">
                      {finding.title}
                    </span>
                    <FreshnessBadge freshness={finding.freshness} />
                  </div>
                  <p className="text-xs text-slate-300">{finding.description}</p>
                  <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-slate-400">
                    <span>
                      Endpoint:{" "}
                      <Link
                        href={`/dashboard/devices/${finding.endpointId}`}
                        className="font-medium text-[#60A5FA] hover:underline"
                      >
                        {finding.hostname}
                      </Link>
                    </span>
                    <span
                      className="inline-flex items-center gap-1"
                      title={formatDateTime(finding.lastCollected)}
                    >
                      <Clock className="h-3 w-3 text-slate-500" />
                      Evidence: {formatRelativeTime(finding.lastCollected)} (
                      {formatDateTime(finding.lastCollected)})
                    </span>
                  </div>
                </div>

                <Link
                  href={`/dashboard/devices/${finding.endpointId}`}
                  className="inline-flex shrink-0 items-center gap-1 self-start rounded-lg border border-slate-800 bg-slate-900 px-3 py-1.5 text-[11px] font-medium text-slate-300 transition hover:border-[#2563EB]/50 hover:text-[#60A5FA] sm:self-center"
                >
                  <span>Inspect Device</span>
                  <ChevronRight className="h-3.5 w-3.5" />
                </Link>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* ===================================================================
          2. PRIORITIZED REMEDIATION RECOMMENDATIONS (ADVISORY ONLY)
      =================================================================== */}
      <section className="rounded-xl border border-slate-800 bg-[#0F172A] p-6 shadow-xl">
        <div className="flex flex-col gap-2 border-b border-slate-800/80 pb-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <Wrench className="h-4 w-4 text-[#60A5FA]" />
              <h2 className="text-sm font-semibold text-white">
                Prioritized Remediation Recommendations
              </h2>
              <span className="rounded-full border border-amber-500/30 bg-amber-500/10 px-2 py-0.5 text-[10px] font-medium text-amber-300">
                Advisory Only • Not Auto-Executed
              </span>
            </div>
            <p className="mt-0.5 text-xs text-slate-400">
              Actionable guidance prioritized by backend intelligence impact and linked to affected endpoints.
            </p>
          </div>
        </div>

        {groupedRecommendations.length === 0 ? (
          <div className="mt-5 rounded-xl border border-dashed border-slate-800 bg-slate-900/30 p-7 text-center text-xs text-slate-400">
            No remediation recommendations generated for the analyzed endpoints.
          </div>
        ) : (
          <div className="mt-5 space-y-3">
            {groupedRecommendations.map((rec) => (
              <div
                key={rec.key}
                className="rounded-xl border border-slate-800 bg-slate-900/50 p-4"
              >
                <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <PriorityBadge priority={rec.priority} />
                      <h3 className="text-xs font-semibold text-white">
                        {rec.title}
                      </h3>
                    </div>
                    <p className="text-xs text-slate-300">{rec.description}</p>
                  </div>

                  <div className="shrink-0 rounded-lg border border-slate-800 bg-[#0B1120] px-2.5 py-1 text-[11px] text-slate-300">
                    Est. time:{" "}
                    <span className="font-medium text-white">
                      {rec.estimatedTime}
                    </span>
                  </div>
                </div>

                <div className="mt-3 rounded-lg border border-slate-800/80 bg-[#0B1120]/80 p-2.5 text-[11px] text-slate-300">
                  <span className="font-semibold text-slate-200">
                    Why it matters:{" "}
                  </span>
                  {rec.businessImpact}
                </div>

                <div className="mt-3 flex flex-wrap items-center gap-2 text-[11px]">
                  <span className="text-slate-400">
                    Affected endpoint{rec.endpoints.length === 1 ? "" : "s"} (
                    {rec.endpoints.length}):
                  </span>
                  {rec.endpoints.map((ep) => (
                    <Link
                      key={ep.id}
                      href={`/dashboard/devices/${ep.id}`}
                      className="inline-flex items-center gap-1.5 rounded-md border border-slate-800 bg-slate-900 px-2 py-0.5 text-[11px] font-medium text-[#60A5FA] transition hover:border-[#2563EB]/50 hover:bg-[#2563EB]/10"
                    >
                      <span>{ep.hostname}</span>
                      {ep.freshness === "STALE" && (
                        <AlertTriangle
                          className="h-3 w-3 text-amber-400"
                          aria-label="Based on stale telemetry"
                        />
                      )}
                    </Link>
                  ))}
                </div>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
