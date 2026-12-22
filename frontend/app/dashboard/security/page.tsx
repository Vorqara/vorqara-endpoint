"use client";

import React, { useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Activity,
  AlertTriangle,
  Building2,
  KeyRound,
  Laptop,
  Loader2,
  Play,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  ShieldQuestion,
  Sparkles,
} from "lucide-react";
import {
  api,
  Endpoint,
  EndpointHealth,
  HealthIntelligenceResult,
  Organization,
  SecurityRecommendationResult,
} from "@/lib/api";
import { useDashboard } from "@/lib/context/dashboard-context";
import {
  extractApiErrorMessage,
  formatRelativeTime,
} from "@/components/dashboard/devices/device-formatters";
import {
  CorrelatedEndpointTelemetry,
  EndpointAnalysisRecord,
  getTelemetryFreshness,
  toCalculateHealthInput,
} from "@/components/dashboard/security/security-utils";
import { SecurityControlsMatrix } from "@/components/dashboard/security/security-controls-matrix";
import { SecurityFindingsPanel } from "@/components/dashboard/security/security-findings-panel";

interface SecurityDashboardContentProps {
  activeOrgId: string;
  activeOrg: Organization | null;
}

function SecurityDashboardContent({
  activeOrgId,
  activeOrg,
}: SecurityDashboardContentProps) {
  const queryClient = useQueryClient();

  const analyzingLockRef = useRef(false);
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [analysisProgress, setAnalysisProgress] = useState<{
    completed: number;
    total: number;
  } | null>(null);
  const [analysisRecords, setAnalysisRecords] = useState<
    EndpointAnalysisRecord[]
  >([]);
  const [hasAnalyzed, setHasAnalyzed] = useState(false);
  const [lastAnalyzedAt, setLastAnalyzedAt] = useState<string | null>(null);
  const [analysisErrors, setAnalysisErrors] = useState<string[]>([]);
  const [aiRecommendation, setAiRecommendation] =
    useState<SecurityRecommendationResult | null>(null);

  // 1. Fetch organization-scoped endpoints
  const {
    data: endpoints = [],
    isLoading: loadingEndpoints,
    isFetching: fetchingEndpoints,
    error: endpointsError,
    refetch: refetchEndpoints,
  } = useQuery({
    queryKey: ["endpoints", activeOrgId],
    queryFn: async () => {
      const response = await api.get<Endpoint[]>("/endpoints");
      return response.data;
    },
  });

  // 2. Fetch organization-scoped endpoint health telemetry
  const {
    data: healthRecords = [],
    isLoading: loadingHealth,
    isFetching: fetchingHealth,
    error: healthError,
    refetch: refetchHealth,
  } = useQuery({
    queryKey: ["endpoint-health", activeOrgId],
    queryFn: async () => {
      const response = await api.get<EndpointHealth[]>("/endpoint-health");
      return response.data;
    },
  });

  // 3. Correlate health records to endpoints strictly by endpointId
  const {
    correlatedEndpoints,
    liveCount,
    staleCount,
    unavailableCount,
    eligibleEndpoints,
  } = useMemo(() => {
    const healthByEndpointId = new Map<string, EndpointHealth>();
    for (const record of healthRecords) {
      healthByEndpointId.set(record.endpointId, record);
    }

    let live = 0;
    let stale = 0;
    let unavailable = 0;
    const correlated: CorrelatedEndpointTelemetry[] = [];
    const eligible: {
      endpoint: Endpoint;
      health: EndpointHealth;
      freshness: "LIVE" | "STALE";
    }[] = [];

    for (const endpoint of endpoints) {
      const health = healthByEndpointId.get(endpoint.id) ?? null;
      const freshness = getTelemetryFreshness(health);

      if (freshness === "LIVE") live += 1;
      else if (freshness === "STALE") stale += 1;
      else unavailable += 1;

      correlated.push({ endpoint, health, freshness });

      if (health && freshness !== "UNAVAILABLE") {
        eligible.push({ endpoint, health, freshness });
      }
    }

    return {
      correlatedEndpoints: correlated,
      liveCount: live,
      staleCount: stale,
      unavailableCount: unavailable,
      eligibleEndpoints: eligible,
    };
  }, [endpoints, healthRecords]);

  // 4. Explicit user-initiated intelligence calculation (POST /api/health-intelligence/calculate)
  async function handleRunAnalysis() {
    if (analyzingLockRef.current) return;

    analyzingLockRef.current = true;
    setIsAnalyzing(true);
    setAnalysisErrors([]);

    try {
      const [endpointsRes, healthRes] = await Promise.all([
        refetchEndpoints(),
        refetchHealth(),
      ]);

      const latestEndpoints = endpointsRes.data ?? endpoints;
      const latestHealth = healthRes.data ?? healthRecords;

      const healthMap = new Map<string, EndpointHealth>();
      for (const record of latestHealth) {
        healthMap.set(record.endpointId, record);
      }

      const targets: {
        endpoint: Endpoint;
        health: EndpointHealth;
        freshness: "LIVE" | "STALE";
      }[] = [];

      for (const ep of latestEndpoints) {
        const h = healthMap.get(ep.id) ?? null;
        const freshness = getTelemetryFreshness(h);
        if (h && freshness !== "UNAVAILABLE") {
          targets.push({ endpoint: ep, health: h, freshness });
        }
      }

      setAnalysisProgress({ completed: 0, total: targets.length });

      const results: EndpointAnalysisRecord[] = [];
      const errors: string[] = [];

      for (let i = 0; i < targets.length; i++) {
        const target = targets[i];
        try {
          const payload = toCalculateHealthInput(target.health);
          const response = await api.post<HealthIntelligenceResult>(
            "/health-intelligence/calculate",
            payload,
          );
          try {
            const aiResponse = await api.post<SecurityRecommendationResult>(
              "/security-intelligence/recommendations",
              {
                ...payload,
                defenderEnabled: payload.defenderEnabled,
                findings: response.data.findings.map(
                  (finding) =>
                    `${finding.severity}: ${finding.title} — ${finding.description}`,
                ),
              },
            );
            setAiRecommendation(aiResponse.data);
          } catch {
            setAiRecommendation({
              provider: "disabled",
              recommendations: [],
              groundedInEvidence: true,
              warning: "AI recommendations are temporarily unavailable.",
            });
          }
          results.push({
            endpoint: target.endpoint,
            health: target.health,
            freshness: target.freshness,
            result: response.data,
            analyzedAt: new Date().toISOString(),
          });
        } catch (err: unknown) {
          errors.push(
            `${target.endpoint.hostname}: ${extractApiErrorMessage(
              err,
              "Calculation failed",
            )}`,
          );
        }

        setAnalysisProgress({ completed: i + 1, total: targets.length });
      }

      setAnalysisRecords(results);
      setAnalysisErrors(errors);
      setHasAnalyzed(true);
      setLastAnalyzedAt(new Date().toISOString());

      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["endpoints", activeOrgId] }),
        queryClient.invalidateQueries({
          queryKey: ["endpoint-health", activeOrgId],
        }),
      ]);
    } finally {
      analyzingLockRef.current = false;
      setIsAnalyzing(false);
    }
  }

  // 5. Transparent fleet-level posture aggregation from analyzed endpoints only
  const fleetMetrics = useMemo(() => {
    const analyzedCount = analysisRecords.length;
    if (analyzedCount === 0) {
      return {
        analyzedCount: 0,
        avgSecurityScore: null as number | null,
        avgHealthScore: null as number | null,
        healthyEndpoints: 0,
        attentionEndpoints: 0,
        criticalFindings: 0,
        highFindings: 0,
        staleAnalyzedCount: 0,
      };
    }

    let sumSec = 0;
    let sumHealth = 0;
    let healthyEndpoints = 0;
    let attentionEndpoints = 0;
    let criticalFindings = 0;
    let highFindings = 0;
    let staleAnalyzedCount = 0;

    for (const rec of analysisRecords) {
      sumSec += rec.result.securityScore;
      sumHealth += rec.result.healthScore;

      if (rec.freshness === "STALE") {
        staleAnalyzedCount += 1;
      }

      const needsAttention =
        rec.result.riskLevel !== "LOW" || rec.result.findings.length > 0;
      if (needsAttention) attentionEndpoints += 1;
      else healthyEndpoints += 1;

      for (const f of rec.result.findings) {
        if (f.severity === "CRITICAL") criticalFindings += 1;
        else if (f.severity === "HIGH") highFindings += 1;
      }
    }

    return {
      analyzedCount,
      avgSecurityScore: Math.round(sumSec / analyzedCount),
      avgHealthScore: Math.round(sumHealth / analyzedCount),
      healthyEndpoints,
      attentionEndpoints,
      criticalFindings,
      highFindings,
      staleAnalyzedCount,
    };
  }, [analysisRecords]);

  const isLoading = loadingEndpoints || loadingHealth;
  const isFetching = fetchingEndpoints || fetchingHealth;
  const fetchError = endpointsError || healthError;

  return (
    <div className="space-y-6">
      {/* =====================================================================
          1. PAGE HEADER & EXPLICIT ANALYSIS ACTION
      ===================================================================== */}
      <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-white sm:text-2xl">
            Security Intelligence &amp; Posture
          </h1>
          <p className="text-xs text-slate-400">
            Rule-based endpoint posture evaluation, telemetry freshness coverage, and prioritized remediation guidance.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {activeOrg && (
            <div className="hidden items-center gap-1.5 rounded-lg border border-slate-800 bg-slate-900/60 px-3 py-1.5 text-xs text-slate-300 sm:flex">
              <Building2 className="h-3.5 w-3.5 text-[#60A5FA]" />
              <span className="font-semibold text-white">{activeOrg.name}</span>
            </div>
          )}

          <button
            type="button"
            onClick={() => {
              void refetchEndpoints();
              void refetchHealth();
            }}
            disabled={isFetching || isAnalyzing}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-800 bg-slate-900/80 px-3 py-2 text-xs font-medium text-slate-300 transition hover:bg-slate-800 hover:text-white disabled:opacity-50"
          >
            <RefreshCw
              className={`h-3.5 w-3.5 text-[#60A5FA] ${
                isFetching ? "animate-spin" : ""
              }`}
            />
            <span>Refresh Telemetry</span>
          </button>

          <button
            type="button"
            disabled={isLoading || isAnalyzing || eligibleEndpoints.length === 0}
            onClick={handleRunAnalysis}
            className="inline-flex items-center gap-2 rounded-lg bg-[#2563EB] px-4 py-2 text-xs font-semibold text-white shadow-lg shadow-[#2563EB]/25 transition hover:bg-[#1D4ED8] disabled:cursor-not-allowed disabled:opacity-50"
          >
            {isAnalyzing ? (
              <>
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                <span>
                  Analyzing{" "}
                  {analysisProgress
                    ? `(${analysisProgress.completed}/${analysisProgress.total})`
                    : "..."}
                </span>
              </>
            ) : (
              <>
                <Play className="h-3.5 w-3.5" />
                <span>
                  {hasAnalyzed
                    ? "Recalculate Posture"
                    : "Run Security Analysis"}
                </span>
              </>
            )}
          </button>
        </div>
      </div>

      {/* =====================================================================
          2. ERRORS & EXCLUDED TELEMETRY DISCLOSURES
      ===================================================================== */}
      {fetchError && (
        <div className="flex flex-col gap-3 rounded-xl border border-rose-900/50 bg-rose-950/30 p-4 text-xs text-rose-300 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-3">
            <AlertTriangle className="h-4 w-4 shrink-0 text-rose-400" />
            <span>
              {extractApiErrorMessage(
                fetchError,
                "Failed to load endpoint telemetry from the backend.",
              )}
            </span>
          </div>
          <button
            type="button"
            onClick={() => {
              void refetchEndpoints();
              void refetchHealth();
            }}
            className="self-start rounded-lg bg-rose-900/40 px-3 py-1.5 text-xs font-medium text-rose-200 transition hover:bg-rose-900/60 sm:self-auto"
          >
            Retry
          </button>
        </div>
      )}

      {aiRecommendation && (
        <div className="rounded-xl border border-violet-500/30 bg-violet-950/20 p-4 text-xs">
          <div className="flex items-center gap-2 font-semibold text-violet-200">
            <Sparkles className="h-4 w-4" />
            <span>AI-assisted recommendations</span>
          </div>
          {aiRecommendation.warning ? (
            <p className="mt-2 text-slate-400">{aiRecommendation.warning}</p>
          ) : aiRecommendation.recommendations.length > 0 ? (
            <ul className="mt-2 list-disc space-y-1 pl-5 text-slate-300">
              {aiRecommendation.recommendations.map((item, index) => (
                <li key={`${index}-${item}`}>{item}</li>
              ))}
            </ul>
          ) : (
            <p className="mt-2 text-slate-400">
              No provider recommendations are available.
            </p>
          )}
        </div>
      )}

      {analysisErrors.length > 0 && (
        <div className="rounded-xl border border-rose-500/30 bg-rose-950/30 p-4 text-xs text-rose-200">
          <div className="flex items-center gap-2 font-semibold text-rose-300">
            <AlertTriangle className="h-4 w-4 shrink-0 text-rose-400" />
            <span>
              Intelligence calculation failed for {analysisErrors.length}{" "}
              endpoint{analysisErrors.length === 1 ? "" : "s"}:
            </span>
          </div>
          <ul className="mt-2 list-disc space-y-1 pl-5 text-[11px] text-rose-300">
            {analysisErrors.map((msg) => (
              <li key={msg}>{msg}</li>
            ))}
          </ul>
        </div>
      )}

      {/* =====================================================================
          3. LOADING SKELETON
      ===================================================================== */}
      {isLoading && (
        <div className="space-y-6 animate-pulse">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {[1, 2, 3, 4].map((i) => (
              <div key={i} className="h-28 rounded-xl bg-[#0F172A] border border-slate-800" />
            ))}
          </div>
          <div className="h-64 rounded-xl bg-[#0F172A] border border-slate-800" />
        </div>
      )}

      {/* =====================================================================
          4. EMPTY FLEET STATE
      ===================================================================== */}
      {!isLoading && !fetchError && endpoints.length === 0 && (
        <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-slate-800 bg-[#0F172A]/60 p-12 text-center">
          <div className="flex h-14 w-14 items-center justify-center rounded-2xl border border-[#2563EB]/30 bg-[#2563EB]/15 text-[#60A5FA]">
            <Laptop className="h-7 w-7" />
          </div>
          <h2 className="mt-4 text-base font-semibold text-white">
            No Endpoints Enrolled in this Organization
          </h2>
          <p className="mt-1.5 max-w-md text-xs text-slate-400">
            Enroll Windows devices first so telemetry and security posture intelligence can be evaluated.
          </p>
          <Link
            href="/dashboard/enrollment"
            className="mt-5 inline-flex items-center gap-2 rounded-lg bg-[#2563EB] px-4 py-2 text-xs font-semibold text-white shadow-lg shadow-[#2563EB]/25 transition hover:bg-[#1D4ED8]"
          >
            <KeyRound className="h-4 w-4" />
            <span>Go to Enrollment</span>
          </Link>
        </div>
      )}

      {/* =====================================================================
          5. MAIN SECURITY OVERVIEW, MATRIX & FINDINGS
      ===================================================================== */}
      {!isLoading && !fetchError && endpoints.length > 0 && (
        <>
          {/* Unavailable Telemetry Exclusion Notice */}
          {unavailableCount > 0 && (
            <div className="flex items-start gap-3 rounded-xl border border-amber-500/30 bg-amber-500/10 p-4 text-xs text-amber-200">
              <ShieldQuestion className="mt-0.5 h-4 w-4 shrink-0 text-amber-400" />
              <div className="text-[11px] leading-relaxed">
                <strong className="text-amber-300">
                  {unavailableCount} of {endpoints.length} enrolled endpoint
                  {endpoints.length === 1 ? " has" : "s have"} unavailable health telemetry.
                </strong>{" "}
                These endpoints are excluded from security score calculations and are never assumed compliant or protected until telemetry is received.
              </div>
            </div>
          )}

          {/* Fleet Security Overview KPI Cards */}
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {/* Overall Security Posture */}
            <div className="rounded-xl border border-slate-800 bg-[#0F172A] p-5 shadow-lg">
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium text-slate-400">
                  Calculated Security Score
                </span>
                <div className="flex h-8 w-8 items-center justify-center rounded-lg border border-[#2563EB]/30 bg-[#2563EB]/15 text-[#60A5FA]">
                  <ShieldCheck className="h-4 w-4" />
                </div>
              </div>
              <div className="mt-3 flex items-baseline gap-2">
                <span className="text-2xl font-bold text-white">
                  {fleetMetrics.avgSecurityScore !== null
                    ? `${fleetMetrics.avgSecurityScore}/100`
                    : "Pending"}
                </span>
              </div>
              <div className="mt-2 text-[10px] text-slate-400">
                {hasAnalyzed
                  ? `From ${fleetMetrics.analyzedCount} of ${endpoints.length} endpoints (${unavailableCount} excluded)`
                  : "Click Run Security Analysis to compute"}
              </div>
            </div>

            {/* Endpoints Healthy vs Attention */}
            <div className="rounded-xl border border-slate-800 bg-[#0F172A] p-5 shadow-lg">
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium text-slate-400">
                  Endpoints Requiring Attention
                </span>
                <div className="flex h-8 w-8 items-center justify-center rounded-lg border border-amber-500/30 bg-amber-500/10 text-amber-400">
                  <AlertTriangle className="h-4 w-4" />
                </div>
              </div>
              <div className="mt-3 flex items-baseline gap-2">
                <span
                  className={`text-2xl font-bold ${
                    fleetMetrics.attentionEndpoints > 0
                      ? "text-amber-400"
                      : "text-white"
                  }`}
                >
                  {hasAnalyzed ? fleetMetrics.attentionEndpoints : "—"}
                </span>
                {hasAnalyzed && (
                  <span className="text-[11px] text-emerald-400">
                    ({fleetMetrics.healthyEndpoints} healthy)
                  </span>
                )}
              </div>
              <div className="mt-2 text-[10px] text-slate-400">
                {hasAnalyzed
                  ? `Evaluated ${formatRelativeTime(lastAnalyzedAt)}`
                  : "Awaiting analysis run"}
              </div>
            </div>

            {/* Critical & High Findings */}
            <div className="rounded-xl border border-slate-800 bg-[#0F172A] p-5 shadow-lg">
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium text-slate-400">
                  Critical &amp; High Findings
                </span>
                <div className="flex h-8 w-8 items-center justify-center rounded-lg border border-rose-500/30 bg-rose-500/10 text-rose-400">
                  <ShieldAlert className="h-4 w-4" />
                </div>
              </div>
              <div className="mt-3 flex items-baseline gap-2">
                <span
                  className={`text-2xl font-bold ${
                    fleetMetrics.criticalFindings + fleetMetrics.highFindings > 0
                      ? "text-rose-400"
                      : "text-white"
                  }`}
                >
                  {hasAnalyzed
                    ? fleetMetrics.criticalFindings + fleetMetrics.highFindings
                    : "—"}
                </span>
                {hasAnalyzed && (
                  <span className="text-[11px] text-slate-400">
                    ({fleetMetrics.criticalFindings} crit /{" "}
                    {fleetMetrics.highFindings} high)
                  </span>
                )}
              </div>
              <div className="mt-2 text-[10px] text-slate-400">
                Rule-based posture detections
              </div>
            </div>

            {/* Telemetry Freshness Coverage */}
            <div className="rounded-xl border border-slate-800 bg-[#0F172A] p-5 shadow-lg">
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium text-slate-400">
                  Telemetry Coverage
                </span>
                <div className="flex h-8 w-8 items-center justify-center rounded-lg border border-emerald-500/30 bg-emerald-500/10 text-emerald-400">
                  <Activity className="h-4 w-4" />
                </div>
              </div>
              <div className="mt-3 flex items-baseline gap-2">
                <span className="text-2xl font-bold text-emerald-400">
                  {liveCount}
                </span>
                <span className="text-[11px] text-slate-400">
                  live (&le;5m)
                </span>
              </div>
              <div className="mt-2 flex flex-wrap items-center gap-2 text-[10px]">
                <span className="text-amber-300">{staleCount} stale</span>
                <span className="text-slate-600">•</span>
                <span className="text-slate-400">
                  {unavailableCount} unavailable
                </span>
              </div>
            </div>
          </div>

          {/* Security Controls Matrix */}
          <SecurityControlsMatrix correlatedEndpoints={correlatedEndpoints} />

          {/* Verified Findings & Recommendations */}
          <SecurityFindingsPanel
            analysisRecords={analysisRecords}
            hasAnalyzed={hasAnalyzed}
            isAnalyzing={isAnalyzing}
            eligibleCount={eligibleEndpoints.length}
            lastAnalyzedAt={lastAnalyzedAt}
            onRunAnalysis={handleRunAnalysis}
          />
        </>
      )}
    </div>
  );
}

export default function SecurityPage() {
  const { activeOrg, activeOrgId, loadingOrgs } = useDashboard();

  if (loadingOrgs) {
    return (
      <div className="space-y-6 animate-pulse">
        <div className="h-10 w-64 rounded-lg bg-slate-800" />
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className="h-28 rounded-xl bg-slate-900" />
          ))}
        </div>
      </div>
    );
  }

  if (!activeOrgId) {
    return (
      <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-slate-800 bg-[#0F172A]/60 p-12 text-center">
        <div className="flex h-12 w-12 items-center justify-center rounded-xl border border-slate-800 bg-slate-900 text-slate-400">
          <Building2 className="h-6 w-6" />
        </div>
        <h1 className="mt-4 text-sm font-semibold text-white">
          No Active Organization Selected
        </h1>
        <p className="mt-1 max-w-md text-xs text-slate-400">
          Select or create an organization in the sidebar to view security intelligence.
        </p>
      </div>
    );
  }

  return (
    <SecurityDashboardContent
      key={activeOrgId}
      activeOrgId={activeOrgId}
      activeOrg={activeOrg}
    />
  );
}
