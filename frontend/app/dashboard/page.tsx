"use client";

import React from "react";
import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import {
  Activity,
  AlertTriangle,
  ArrowRight,
  Building2,
  CheckCircle2,
  Clock,
  KeyRound,
  Laptop,
  Lock,
  RefreshCw,
  Shield,
  ShieldAlert,
  ShieldCheck,
  ShieldQuestion,
  WifiOff,
  XCircle,
} from "lucide-react";
import { api, DashboardSummary, EndpointHealth } from "@/lib/api";
import { useDashboard } from "@/lib/context/dashboard-context";
import {
  computeOverviewPostureMetrics,
  resolveOverviewViewState,
} from "@/lib/dashboard/overview-metrics";

export default function DashboardOverviewPage() {
  const { activeOrg, activeOrgId, loadingOrgs, orgError, refreshOrganizations } =
    useDashboard();

  // 1. Fetch Fleet Summary KPIs (only when organization context is resolved)
  const {
    data: summary,
    isLoading: loadingSummary,
    error: summaryError,
    refetch: refetchSummary,
    isFetching: isFetchingSummary,
  } = useQuery({
    queryKey: ["dashboard-summary", activeOrgId],
    queryFn: async () => {
      const res = await api.get<DashboardSummary>("/endpoints/dashboard/summary");
      return res.data;
    },
    enabled: Boolean(activeOrgId),
  });

  // 2. Fetch Fleet Health Records (Tenant Scoped)
  const {
    data: healthRecords,
    isLoading: loadingHealth,
    error: healthError,
    refetch: refetchHealth,
    isFetching: isFetchingHealth,
  } = useQuery({
    queryKey: ["endpoint-health", activeOrgId],
    queryFn: async () => {
      const res = await api.get<EndpointHealth[]>("/endpoint-health");
      return res.data;
    },
    enabled: Boolean(activeOrgId),
  });

  const isLoadingData = Boolean(activeOrgId) && (loadingSummary || loadingHealth);
  const isRefreshing = isFetchingSummary || isFetchingHealth;
  const hasError = Boolean(summaryError || healthError);

  const viewState = resolveOverviewViewState({
    loadingOrgs,
    activeOrgId,
    isLoadingData,
    hasError,
  });

  function handleRefreshAll() {
    if (!activeOrgId) return;
    void refetchSummary();
    void refetchHealth();
  }

  // --------------------------------------------------------------------------
  // Health & Security Posture Calculations
  // Strictly filters to fresh telemetry (<= 5 min) and never presents static DB
  // defaults (100) as verified security intelligence scores.
  // --------------------------------------------------------------------------
  const posture = computeOverviewPostureMetrics(
    healthRecords || [],
    summary?.totalEndpoints ?? 0,
  );

  const onlinePercent =
    summary && summary.totalEndpoints > 0
      ? Math.round((summary.onlineEndpoints / summary.totalEndpoints) * 100)
      : 0;

  return (
    <div className="space-y-6">
      {/* =====================================================================
          1. HEADER & CONTROLS
      ===================================================================== */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-white sm:text-2xl">
            Fleet Overview & Telemetry
          </h1>
          <p className="text-xs text-slate-400">
            Real-time security telemetry, endpoint connectivity and compliance posture.
          </p>
        </div>

        <div className="flex items-center gap-2.5">
          {activeOrg && (
            <div className="hidden items-center gap-1.5 rounded-lg border border-slate-800 bg-slate-900/60 px-3 py-1.5 text-xs text-slate-300 sm:flex">
              <Building2 className="h-3.5 w-3.5 text-[#60A5FA]" />
              <span className="font-semibold text-white">{activeOrg.name}</span>
              <span className="rounded bg-[#2563EB]/20 px-1.5 py-0.5 text-[10px] font-medium text-[#60A5FA]">
                {activeOrg.status}
              </span>
            </div>
          )}

          <button
            type="button"
            onClick={handleRefreshAll}
            disabled={!activeOrgId || isRefreshing}
            className="flex items-center gap-1.5 rounded-lg border border-slate-800 bg-slate-900/80 px-3 py-1.5 text-xs font-medium text-slate-300 transition hover:bg-slate-800 hover:text-white disabled:opacity-50"
            title="Refresh fleet telemetry"
          >
            <RefreshCw
              className={`h-3.5 w-3.5 text-[#60A5FA] ${
                isRefreshing ? "animate-spin" : ""
              }`}
            />
            <span>{isRefreshing ? "Refreshing..." : "Refresh"}</span>
          </button>
        </div>
      </div>

      {/* =====================================================================
          2. ORGANIZATION LOADING / EMPTY / ERROR STATES
      ===================================================================== */}
      {viewState === "NO_ORG" && (
        <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-slate-800 bg-[#0F172A]/60 p-12 text-center">
          <div className="flex h-12 w-12 items-center justify-center rounded-xl border border-slate-800 bg-slate-900 text-slate-400">
            <Building2 className="h-6 w-6" />
          </div>
          <h2 className="mt-4 text-sm font-semibold text-white">
            No Organization Assigned
          </h2>
          <p className="mt-1.5 max-w-md text-xs text-slate-400">
            {orgError
              ? "Unable to resolve your organization memberships right now. Retry loading organizations to view fleet telemetry."
              : "Your account is not currently assigned to an active organization. Contact an administrator or select an organization once assigned."}
          </p>
          {orgError && (
            <button
              type="button"
              onClick={() => void refreshOrganizations()}
              className="mt-4 inline-flex items-center gap-1.5 rounded-lg bg-[#2563EB] px-3.5 py-2 text-xs font-semibold text-white transition hover:bg-[#1D4ED8]"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              <span>Retry Organization Lookup</span>
            </button>
          )}
        </div>
      )}

      {viewState === "ERROR" && (
        <div className="flex items-center justify-between rounded-xl border border-red-900/50 bg-red-950/30 p-4 text-xs text-red-300">
          <div className="flex items-center gap-3">
            <AlertTriangle className="h-4 w-4 shrink-0 text-red-400" />
            <span>
              Failed to load fleet summary from the backend. Verify active session and network connection.
            </span>
          </div>
          <button
            type="button"
            onClick={handleRefreshAll}
            className="rounded bg-red-900/40 px-2.5 py-1 text-xs font-medium text-red-200 transition hover:bg-red-900/60"
          >
            Retry
          </button>
        </div>
      )}

      {/* =====================================================================
          3. KPI SUMMARY CARDS (4-COLUMN GRID)
      ===================================================================== */}
      {viewState === "LOADING_ORGS" || viewState === "LOADING_DATA" ? (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {[1, 2, 3, 4].map((i) => (
            <div
              key={i}
              className="h-28 rounded-xl border border-slate-800 bg-[#0F172A] p-5 animate-pulse"
            >
              <div className="flex items-center justify-between">
                <div className="h-3 w-20 rounded bg-slate-800" />
                <div className="h-8 w-8 rounded-lg bg-slate-800" />
              </div>
              <div className="mt-4 h-6 w-14 rounded bg-slate-800" />
            </div>
          ))}
        </div>
      ) : viewState === "READY" && summary ? (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {/* Total Endpoints */}
          <div className="rounded-xl border border-slate-800 bg-[#0F172A] p-5 shadow-lg">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-slate-400">
                Total Fleet Size
              </span>
              <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#2563EB]/15 text-[#60A5FA] border border-[#2563EB]/30">
                <Laptop className="h-4 w-4" />
              </div>
            </div>
            <div className="mt-3 flex items-baseline gap-2">
              <span className="text-2xl font-bold tracking-tight text-white">
                {summary.totalEndpoints}
              </span>
              <span className="text-[11px] text-slate-400">
                managed system{summary.totalEndpoints === 1 ? "" : "s"}
              </span>
            </div>
            <div className="mt-2 text-[10px] text-slate-400">
              Enrolled Windows endpoints
            </div>
          </div>

          {/* Online Endpoints */}
          <div className="rounded-xl border border-slate-800 bg-[#0F172A] p-5 shadow-lg">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-slate-400">
                Online & Connected
              </span>
              <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-emerald-500/15 text-emerald-400 border border-emerald-500/30">
                <Activity className="h-4 w-4" />
              </div>
            </div>
            <div className="mt-3 flex items-baseline gap-2">
              <span className="text-2xl font-bold tracking-tight text-emerald-400">
                {summary.onlineEndpoints}
              </span>
              {summary.totalEndpoints > 0 && (
                <span className="text-[11px] text-slate-400">
                  ({onlinePercent}% of fleet)
                </span>
              )}
            </div>
            <div className="mt-2 flex items-center gap-1.5 text-[10px] text-slate-400">
              <span className="relative flex h-2 w-2">
                <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400 opacity-75" />
                <span className="relative inline-flex h-2 w-2 rounded-full bg-emerald-500" />
              </span>
              <span>Active heartbeats reporting</span>
            </div>
          </div>

          {/* Offline Endpoints */}
          <div className="rounded-xl border border-slate-800 bg-[#0F172A] p-5 shadow-lg">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-slate-400">
                Offline Devices
              </span>
              <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-slate-800 text-slate-400 border border-slate-700">
                <WifiOff className="h-4 w-4" />
              </div>
            </div>
            <div className="mt-3 flex items-baseline gap-2">
              <span className="text-2xl font-bold tracking-tight text-slate-300">
                {summary.offlineEndpoints}
              </span>
              <span className="text-[11px] text-slate-400">
                device{summary.offlineEndpoints === 1 ? "" : "s"}
              </span>
            </div>
            <div className="mt-2 text-[10px] text-slate-400">
              Heartbeat missed &gt; 5 min
            </div>
          </div>

          {/* Isolated Endpoints */}
          <div className="rounded-xl border border-slate-800 bg-[#0F172A] p-5 shadow-lg">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-slate-400">
                Marked isolated
              </span>
              <div
                className={`flex h-8 w-8 items-center justify-center rounded-lg border ${
                  summary.isolatedEndpoints > 0
                    ? "bg-amber-500/15 text-amber-400 border-amber-500/30"
                    : "bg-slate-800 text-slate-400 border-slate-700"
                }`}
              >
                <ShieldAlert className="h-4 w-4" />
              </div>
            </div>
            <div className="mt-3 flex items-baseline gap-2">
              <span
                className={`text-2xl font-bold tracking-tight ${
                  summary.isolatedEndpoints > 0
                    ? "text-amber-400"
                    : "text-slate-300"
                }`}
              >
                {summary.isolatedEndpoints}
              </span>
              <span className="text-[11px] text-slate-400">
                recorded
              </span>
            </div>
            <div className="mt-2 text-[10px] text-slate-400">
              {summary.isolatedEndpoints > 0
                ? "Database marker only; agent-enforced isolation is unsupported."
                : "No endpoint is marked isolated."}
            </div>
          </div>
        </div>
      ) : null}

      {/* Additional Endpoint Statuses Pill (Quarantined / Retired) */}
      {viewState === "READY" &&
        summary &&
        (summary.quarantinedEndpoints > 0 || summary.retiredEndpoints > 0) && (
          <div className="flex items-center gap-4 rounded-lg border border-slate-800 bg-slate-900/60 px-4 py-2 text-xs text-slate-400">
            <span className="font-medium text-slate-300">Additional Statuses:</span>
            {summary.quarantinedEndpoints > 0 && (
              <span className="text-amber-300">
                Marked quarantined (unverified): {summary.quarantinedEndpoints}
              </span>
            )}
            {summary.retiredEndpoints > 0 && (
              <span className="text-slate-400">
                Retired / Revoked: {summary.retiredEndpoints}
              </span>
            )}
          </div>
        )}

      {/* =====================================================================
          4. EMPTY FLEET STATE
      ===================================================================== */}
      {viewState === "READY" && summary && summary.totalEndpoints === 0 && (
        <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-slate-800 bg-[#0F172A]/60 p-12 text-center">
          <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-[#2563EB]/15 text-[#60A5FA] border border-[#2563EB]/30">
            <Laptop className="h-7 w-7" />
          </div>
          <h2 className="mt-4 text-base font-semibold text-white">
            No Endpoints Enrolled in this Organization
          </h2>
          <p className="mt-1.5 max-w-md text-xs text-slate-400">
            This tenant currently has no enrolled Windows devices. Generate a cryptographically secure enrollment token to connect the Vorqara Windows agent.
          </p>
          <div className="mt-5">
            <Link
              href="/dashboard/enrollment"
              className="inline-flex items-center gap-2 rounded-lg bg-[#2563EB] px-4 py-2 text-xs font-semibold text-white shadow-lg shadow-[#2563EB]/25 transition hover:bg-[#1D4ED8]"
            >
              <KeyRound className="h-4 w-4" />
              <span>Generate Enrollment Token</span>
            </Link>
          </div>
        </div>
      )}

      {/* =====================================================================
          5. FLEET HEALTH & SECURITY POSTURE
      ===================================================================== */}
      {viewState === "READY" && summary && summary.totalEndpoints > 0 && (
        <div className="rounded-xl border border-slate-800 bg-[#0F172A] p-6 shadow-xl">
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between border-b border-slate-800/80 pb-4">
            <div>
              <div className="flex items-center gap-2">
                <ShieldCheck className="h-5 w-5 text-[#60A5FA]" />
                <h2 className="text-sm font-semibold text-white">
                  Fleet Security Posture &amp; Compliance
                </h2>
              </div>
              <p className="mt-0.5 text-xs text-slate-400">
                Aggregated from live endpoint telemetry collected within the last 5 minutes.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2 text-xs text-slate-400">
              <span>
                Calculated from{" "}
                <span className="font-semibold text-slate-200">
                  {posture.freshCount}
                </span>{" "}
                of{" "}
                <span className="font-semibold text-slate-200">
                  {summary.totalEndpoints}
                </span>{" "}
                endpoints
              </span>
              {(posture.staleCount > 0 || posture.unavailableCount > 0) && (
                <span className="rounded-full border border-slate-800 bg-slate-900 px-2 py-0.5 text-[10px] text-amber-300">
                  {posture.staleCount} stale • {posture.unavailableCount} unavailable
                </span>
              )}
            </div>
          </div>

          <div className="mt-6 space-y-6">
            {/* Dual Score Summary — Honest Pending State */}
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              {/* Health Score */}
              <div className="flex items-center justify-between gap-4 rounded-lg border border-slate-800 bg-slate-900/60 p-4">
                <div className="flex items-center gap-4">
                  <div className="flex h-14 w-20 shrink-0 items-center justify-center rounded-xl border border-slate-700 bg-slate-800/80 text-xs font-semibold uppercase tracking-wider text-slate-300">
                    Pending
                  </div>
                  <div className="space-y-0.5">
                    <div className="text-xs font-semibold text-white">
                      Verified Health Score
                    </div>
                    <div className="text-[11px] text-slate-400">
                      Requires on-demand rule evaluation rather than unverified ingestion defaults.
                    </div>
                  </div>
                </div>
              </div>

              {/* Security Score */}
              <div className="flex items-center justify-between gap-4 rounded-lg border border-slate-800 bg-slate-900/60 p-4">
                <div className="flex items-center gap-4">
                  <div className="flex h-14 w-20 shrink-0 items-center justify-center rounded-xl border border-[#2563EB]/30 bg-[#2563EB]/10 text-xs font-semibold uppercase tracking-wider text-[#60A5FA]">
                    Pending
                  </div>
                  <div className="space-y-0.5">
                    <div className="text-xs font-semibold text-white">
                      Verified Security Score
                    </div>
                    <div className="text-[11px] text-slate-400">
                      Run{" "}
                      <Link
                        href="/dashboard/security"
                        className="font-medium text-[#60A5FA] hover:underline"
                      >
                        Security Intelligence
                      </Link>{" "}
                      for verified calculations.
                    </div>
                  </div>
                </div>
              </div>
            </div>

            {/* Core Security Controls Breakdown (Live Telemetry Only) */}
            {posture.freshCount === 0 ? (
              <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-slate-800 bg-slate-900/40 p-7 text-center">
                {posture.staleCount > 0 ? (
                  <Clock className="h-6 w-6 text-amber-400" />
                ) : (
                  <ShieldQuestion className="h-6 w-6 text-slate-500" />
                )}
                <p className="mt-2.5 text-xs font-semibold text-slate-200">
                  No Live Telemetry Within the Last 5 Minutes
                </p>
                <p className="mt-1 max-w-md text-[11px] text-slate-400">
                  {posture.staleCount > 0
                    ? `${posture.staleCount} endpoint${posture.staleCount === 1 ? " has" : "s have"} stale telemetry (>5m) and ${posture.unavailableCount} unavailable. Stale records are excluded from live compliance rates.`
                    : `All ${summary.totalEndpoints} enrolled endpoint${summary.totalEndpoints === 1 ? " has" : "s have"} unavailable telemetry. Control adoption rates will populate once live heartbeats and telemetry arrive.`}
                </p>
              </div>
            ) : (
              <div className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-medium text-slate-300">
                  <span>Core Security Controls Adoption Rate (Live Telemetry)</span>
                  <span className="text-[11px] font-normal text-slate-400">
                    Based on {posture.freshCount} of {summary.totalEndpoints} endpoints
                  </span>
                </div>

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-5">
                  {/* Defender */}
                  <div className="rounded-lg border border-slate-800 bg-slate-900/40 p-3">
                    <div className="flex items-center justify-between text-xs">
                      <span className="text-slate-400">Defender</span>
                      {posture.defenderRate >= 80 ? (
                        <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400" />
                      ) : (
                        <XCircle className="h-3.5 w-3.5 text-amber-400" />
                      )}
                    </div>
                    <div className="mt-2 text-lg font-bold text-white">
                      {posture.defenderRate}%
                    </div>
                    <div className="text-[10px] text-slate-400">
                      {posture.defenderCount}/{posture.freshCount} live devices
                    </div>
                  </div>

                  {/* Firewall */}
                  <div className="rounded-lg border border-slate-800 bg-slate-900/40 p-3">
                    <div className="flex items-center justify-between text-xs">
                      <span className="text-slate-400">Firewall</span>
                      {posture.firewallRate >= 80 ? (
                        <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400" />
                      ) : (
                        <XCircle className="h-3.5 w-3.5 text-amber-400" />
                      )}
                    </div>
                    <div className="mt-2 text-lg font-bold text-white">
                      {posture.firewallRate}%
                    </div>
                    <div className="text-[10px] text-slate-400">
                      {posture.firewallCount}/{posture.freshCount} live devices
                    </div>
                  </div>

                  {/* BitLocker */}
                  <div className="rounded-lg border border-slate-800 bg-slate-900/40 p-3">
                    <div className="flex items-center justify-between text-xs">
                      <span className="text-slate-400">BitLocker</span>
                      {posture.bitLockerRate >= 80 ? (
                        <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400" />
                      ) : (
                        <XCircle className="h-3.5 w-3.5 text-amber-400" />
                      )}
                    </div>
                    <div className="mt-2 text-lg font-bold text-white">
                      {posture.bitLockerRate}%
                    </div>
                    <div className="text-[10px] text-slate-400">
                      {posture.bitLockerCount}/{posture.freshCount} live devices
                    </div>
                  </div>

                  {/* Secure Boot */}
                  <div className="rounded-lg border border-slate-800 bg-slate-900/40 p-3">
                    <div className="flex items-center justify-between text-xs">
                      <span className="text-slate-400">Secure Boot</span>
                      {posture.secureBootRate >= 80 ? (
                        <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400" />
                      ) : (
                        <XCircle className="h-3.5 w-3.5 text-amber-400" />
                      )}
                    </div>
                    <div className="mt-2 text-lg font-bold text-white">
                      {posture.secureBootRate}%
                    </div>
                    <div className="text-[10px] text-slate-400">
                      {posture.secureBootCount}/{posture.freshCount} live devices
                    </div>
                  </div>

                  {/* TPM 2.0 */}
                  <div className="rounded-lg border border-slate-800 bg-slate-900/40 p-3">
                    <div className="flex items-center justify-between text-xs">
                      <span className="text-slate-400">TPM 2.0</span>
                      {posture.tpmRate >= 80 ? (
                        <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400" />
                      ) : (
                        <XCircle className="h-3.5 w-3.5 text-amber-400" />
                      )}
                    </div>
                    <div className="mt-2 text-lg font-bold text-white">
                      {posture.tpmRate}%
                    </div>
                    <div className="text-[10px] text-slate-400">
                      {posture.tpmCount}/{posture.freshCount} live devices
                    </div>
                  </div>
                </div>
              </div>
            )}

            {/* Methodology Footer */}
            <div className="rounded-lg border border-slate-800/80 bg-slate-900/30 p-3 text-[11px] text-slate-400">
              <span className="font-medium text-slate-300">Methodology: </span>
              Control adoption rates include only the{" "}
              <span className="text-slate-200">{posture.freshCount}</span> endpoint
              {posture.freshCount === 1 ? "" : "s"} with telemetry collected within the last 5 minutes (
              {posture.staleCount} stale, {posture.unavailableCount} unavailable excluded). Persisted ingestion defaults are not displayed as verified security scores.
            </div>
          </div>
        </div>
      )}

      {/* =====================================================================
          6. QUICK ACTIONS SHORTCUTS
      ===================================================================== */}
      <div className="rounded-xl border border-slate-800 bg-[#0F172A] p-6 shadow-xl">
        <div className="flex items-center gap-2 border-b border-slate-800/80 pb-3">
          <Shield className="h-4 w-4 text-[#60A5FA]" />
          <h2 className="text-xs font-semibold uppercase tracking-wider text-slate-400">
            Quick Actions & Navigation
          </h2>
        </div>

        <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-3">
          {/* View Endpoints */}
          <Link
            href="/dashboard/devices"
            className="group flex flex-col justify-between rounded-lg border border-slate-800 bg-slate-900/50 p-4 transition hover:border-[#2563EB]/50 hover:bg-slate-900"
          >
            <div>
              <div className="flex items-center justify-between">
                <Laptop className="h-4 w-4 text-[#60A5FA]" />
                <ArrowRight className="h-4 w-4 text-slate-500 transition-transform group-hover:translate-x-1 group-hover:text-white" />
              </div>
              <div className="mt-3 text-xs font-semibold text-white">
                Endpoint Inventory
              </div>
              <p className="mt-1 text-[11px] text-slate-400">
                View detailed hostnames, IP addresses, OS versions, and isolation controls.
              </p>
            </div>
            <div className="mt-3 text-[10px] font-medium text-[#60A5FA]">
              View all devices &rarr;
            </div>
          </Link>

          {/* Generate Enrollment Token */}
          <Link
            href="/dashboard/enrollment"
            className="group flex flex-col justify-between rounded-lg border border-slate-800 bg-slate-900/50 p-4 transition hover:border-[#2563EB]/50 hover:bg-slate-900"
          >
            <div>
              <div className="flex items-center justify-between">
                <KeyRound className="h-4 w-4 text-[#60A5FA]" />
                <ArrowRight className="h-4 w-4 text-slate-500 transition-transform group-hover:translate-x-1 group-hover:text-white" />
              </div>
              <div className="mt-3 text-xs font-semibold text-white">
                Device Enrollment
              </div>
              <p className="mt-1 text-[11px] text-slate-400">
                Generate cryptographic one-time tokens to deploy new Windows agents.
              </p>
            </div>
            <div className="mt-3 text-[10px] font-medium text-[#60A5FA]">
              Manage tokens &rarr;
            </div>
          </Link>

          {/* Security & Remediation */}
          <Link
            href="/dashboard/security"
            className="group flex flex-col justify-between rounded-lg border border-slate-800 bg-slate-900/50 p-4 transition hover:border-[#2563EB]/50 hover:bg-slate-900"
          >
            <div>
              <div className="flex items-center justify-between">
                <Lock className="h-4 w-4 text-[#60A5FA]" />
                <ArrowRight className="h-4 w-4 text-slate-500 transition-transform group-hover:translate-x-1 group-hover:text-white" />
              </div>
              <div className="mt-3 text-xs font-semibold text-white">
                Security Intelligence
              </div>
              <p className="mt-1 text-[11px] text-slate-400">
                Review automated security findings and prioritized remediation recommendations.
              </p>
            </div>
            <div className="mt-3 text-[10px] font-medium text-[#60A5FA]">
              View findings &rarr;
            </div>
          </Link>
        </div>
      </div>
    </div>
  );
}
