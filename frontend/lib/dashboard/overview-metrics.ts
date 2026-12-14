import type { EndpointHealth } from "../types";

export const OVERVIEW_TELEMETRY_STALE_THRESHOLD_MS = 5 * 60 * 1000;

export type OverviewViewState =
  | "LOADING_ORGS"
  | "NO_ORG"
  | "LOADING_DATA"
  | "ERROR"
  | "READY";

export function resolveOverviewViewState(params: {
  loadingOrgs: boolean;
  activeOrgId: string | null;
  isLoadingData: boolean;
  hasError: boolean;
}): OverviewViewState {
  if (params.loadingOrgs) return "LOADING_ORGS";
  if (!params.activeOrgId) return "NO_ORG";
  if (params.isLoadingData) return "LOADING_DATA";
  if (params.hasError) return "ERROR";
  return "READY";
}

export interface OverviewPostureMetrics {
  freshCount: number;
  staleCount: number;
  unavailableCount: number;
  totalEndpoints: number;
  defenderRate: number;
  defenderCount: number;
  firewallRate: number;
  firewallCount: number;
  bitLockerRate: number;
  bitLockerCount: number;
  secureBootRate: number;
  secureBootCount: number;
  tpmRate: number;
  tpmCount: number;
  /**
   * GET /api/endpoint-health records store static defaults (100) on creation
   * and are not automatically recalculated on telemetry update. Verified scores
   * require explicit evaluation on /dashboard/security.
   */
  verifiedScoreStatus: "PENDING";
}

export function isHealthRecordFresh(
  record: EndpointHealth | null | undefined,
  nowMs: number = Date.now(),
): boolean {
  if (!record || !record.lastCollected) return false;
  const collectedMs = new Date(record.lastCollected).getTime();
  if (Number.isNaN(collectedMs)) return false;
  return nowMs - collectedMs <= OVERVIEW_TELEMETRY_STALE_THRESHOLD_MS;
}

export function computeOverviewPostureMetrics(
  healthRecords: EndpointHealth[],
  totalEndpoints: number,
  nowMs: number = Date.now(),
): OverviewPostureMetrics {
  const validRecords = (healthRecords || []).filter(
    (r): r is EndpointHealth => Boolean(r && typeof r.endpointId === "string"),
  );

  const freshRecords: EndpointHealth[] = [];
  let staleCount = 0;

  for (const record of validRecords) {
    if (isHealthRecordFresh(record, nowMs)) {
      freshRecords.push(record);
    } else {
      staleCount += 1;
    }
  }

  const freshCount = freshRecords.length;
  const normalizedTotal = Math.max(totalEndpoints, validRecords.length);
  const unavailableCount = Math.max(0, normalizedTotal - validRecords.length);

  let defenderCount = 0;
  let firewallCount = 0;
  let bitLockerCount = 0;
  let secureBootCount = 0;
  let tpmCount = 0;

  for (const record of freshRecords) {
    if (record.defenderEnabled) defenderCount += 1;
    if (record.firewallEnabled) firewallCount += 1;
    if (record.bitLockerEnabled) bitLockerCount += 1;
    if (record.secureBootEnabled) secureBootCount += 1;
    if (record.tpmEnabled) tpmCount += 1;
  }

  const rate = (count: number) =>
    freshCount > 0 ? Math.round((count / freshCount) * 100) : 0;

  return {
    freshCount,
    staleCount,
    unavailableCount,
    totalEndpoints: normalizedTotal,
    defenderRate: rate(defenderCount),
    defenderCount,
    firewallRate: rate(firewallCount),
    firewallCount,
    bitLockerRate: rate(bitLockerCount),
    bitLockerCount,
    secureBootRate: rate(secureBootCount),
    secureBootCount,
    tpmRate: rate(tpmCount),
    tpmCount,
    verifiedScoreStatus: "PENDING",
  };
}
