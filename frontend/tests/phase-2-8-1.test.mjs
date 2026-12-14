import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  computeOverviewPostureMetrics,
  isHealthRecordFresh,
  OVERVIEW_TELEMETRY_STALE_THRESHOLD_MS,
  resolveOverviewViewState,
} from "../lib/dashboard/overview-metrics.ts";
import {
  ACCESS_TOKEN_STORAGE_KEY,
  ACTIVE_ORG_STORAGE_KEY,
  clearAuthenticatedSession,
  establishAuthenticatedSession,
  prepareFreshLoginSession,
  reconcileActiveOrganization,
} from "../lib/auth/session-helpers.ts";

function createMemoryStorage(initial = {}) {
  const map = new Map(Object.entries(initial));
  return {
    getItem(key) {
      return map.has(key) ? map.get(key) : null;
    },
    setItem(key, value) {
      map.set(key, String(value));
    },
    removeItem(key) {
      map.delete(key);
    },
    dump() {
      return Object.fromEntries(map.entries());
    },
  };
}

describe("Phase 2.8.1 Fix 1: Overview loading and empty-organization state", () => {
  it("returns LOADING_ORGS while organization memberships are resolving", () => {
    const state = resolveOverviewViewState({
      loadingOrgs: true,
      activeOrgId: null,
      isLoadingData: false,
      hasError: false,
    });
    assert.equal(state, "LOADING_ORGS");
  });

  it("returns NO_ORG when loadingOrgs completes with no active organization", () => {
    const state = resolveOverviewViewState({
      loadingOrgs: false,
      activeOrgId: null,
      isLoadingData: false,
      hasError: false,
    });
    assert.equal(state, "NO_ORG");
  });

  it("distinguishes LOADING_DATA, ERROR, and READY states when organization exists", () => {
    assert.equal(
      resolveOverviewViewState({
        loadingOrgs: false,
        activeOrgId: "org-1",
        isLoadingData: true,
        hasError: false,
      }),
      "LOADING_DATA",
    );

    assert.equal(
      resolveOverviewViewState({
        loadingOrgs: false,
        activeOrgId: "org-1",
        isLoadingData: false,
        hasError: true,
      }),
      "ERROR",
    );

    assert.equal(
      resolveOverviewViewState({
        loadingOrgs: false,
        activeOrgId: "org-1",
        isLoadingData: false,
        hasError: false,
      }),
      "READY",
    );
  });
});

describe("Phase 2.8.1 Fix 2: Overview telemetry freshness & score accuracy", () => {
  const now = Date.UTC(2026, 11, 14, 15, 0, 0);

  const makeHealth = (overrides = {}) => ({
    id: "h-1",
    endpointId: "ep-1",
    cpuUsage: 20,
    memoryUsage: 40,
    diskUsage: 50,
    uptimeSeconds: 3600,
    defenderEnabled: true,
    firewallEnabled: true,
    bitLockerEnabled: true,
    secureBootEnabled: true,
    tpmEnabled: true,
    agentRunning: true,
    networkConnected: true,
    pendingRestart: false,
    healthScore: 100,
    securityScore: 100,
    riskScore: 0,
    lastCollected: new Date(now - 60_000).toISOString(),
    createdAt: new Date(now - 60_000).toISOString(),
    updatedAt: new Date(now - 60_000).toISOString(),
    ...overrides,
  });

  it("classifies records older than 5 minutes or invalid as stale", () => {
    const freshRecord = makeHealth({
      lastCollected: new Date(now - OVERVIEW_TELEMETRY_STALE_THRESHOLD_MS).toISOString(),
    });
    const staleRecord = makeHealth({
      endpointId: "ep-2",
      lastCollected: new Date(now - OVERVIEW_TELEMETRY_STALE_THRESHOLD_MS - 1000).toISOString(),
    });
    const invalidRecord = makeHealth({
      endpointId: "ep-3",
      lastCollected: "not-a-date",
    });

    assert.equal(isHealthRecordFresh(freshRecord, now), true);
    assert.equal(isHealthRecordFresh(staleRecord, now), false);
    assert.equal(isHealthRecordFresh(invalidRecord, now), false);
  });

  it("excludes stale and unavailable endpoints from live adoption rates and keeps scores PENDING", () => {
    const freshHealthy = makeHealth({
      endpointId: "ep-1",
      defenderEnabled: true,
      bitLockerEnabled: false,
      lastCollected: new Date(now - 2 * 60_000).toISOString(),
    });
    const staleProtected = makeHealth({
      endpointId: "ep-2",
      defenderEnabled: true,
      bitLockerEnabled: true,
      healthScore: 100,
      securityScore: 100,
      lastCollected: new Date(now - 10 * 60_000).toISOString(),
    });

    // 4 total endpoints: 1 fresh, 1 stale, 2 unavailable (no telemetry record)
    const metrics = computeOverviewPostureMetrics(
      [freshHealthy, staleProtected],
      4,
      now,
    );

    assert.equal(metrics.freshCount, 1);
    assert.equal(metrics.staleCount, 1);
    assert.equal(metrics.unavailableCount, 2);
    assert.equal(metrics.defenderRate, 100);
    assert.equal(metrics.defenderCount, 1);
    assert.equal(metrics.bitLockerRate, 0);
    assert.equal(metrics.bitLockerCount, 0);
    assert.equal(metrics.verifiedScoreStatus, "PENDING");
  });
});

describe("Phase 2.8.1 Fix 3: Query cache clearing on sign-out", () => {
  it("clears token, active organization ID, and React Query cache", () => {
    const storage = createMemoryStorage({
      [ACCESS_TOKEN_STORAGE_KEY]: "jwt-user-a",
      [ACTIVE_ORG_STORAGE_KEY]: "org-alpha",
    });

    let clearCalls = 0;
    const fakeQueryClient = {
      clear() {
        clearCalls += 1;
      },
    };

    clearAuthenticatedSession(fakeQueryClient, storage);

    assert.equal(storage.getItem(ACCESS_TOKEN_STORAGE_KEY), null);
    assert.equal(storage.getItem(ACTIVE_ORG_STORAGE_KEY), null);
    assert.equal(clearCalls, 1);
  });
});

describe("Phase 2.8.1 Fix 4: Prevent stale organization context on fresh login", () => {
  const orgAlpha = {
    id: "org-alpha",
    name: "Alpha Corp",
    slug: "alpha",
    description: null,
    website: null,
    email: null,
    phone: null,
    country: null,
    timezone: "UTC",
    logoUrl: null,
    subscriptionPlan: "FREE",
    status: "ACTIVE",
    createdAt: "",
    updatedAt: "",
    deletedAt: null,
  };
  const orgBeta = { ...orgAlpha, id: "org-beta", name: "Beta Corp", slug: "beta" };
  const orgGamma = { ...orgAlpha, id: "org-gamma", name: "Gamma Corp", slug: "gamma" };

  it("wipes prior user org and query cache on fresh login and selects newly authorized org", () => {
    const storage = createMemoryStorage({
      [ACCESS_TOKEN_STORAGE_KEY]: "old-jwt",
      [ACTIVE_ORG_STORAGE_KEY]: "org-alpha",
    });

    let clearCalls = 0;
    const fakeQueryClient = {
      clear() {
        clearCalls += 1;
      },
    };

    prepareFreshLoginSession(fakeQueryClient, storage);
    assert.equal(storage.getItem(ACTIVE_ORG_STORAGE_KEY), null);

    establishAuthenticatedSession("new-user-jwt", fakeQueryClient, storage);
    assert.equal(storage.getItem(ACCESS_TOKEN_STORAGE_KEY), "new-user-jwt");
    assert.equal(storage.getItem(ACTIVE_ORG_STORAGE_KEY), null);
    assert.equal(clearCalls, 2);

    // User B only belongs to Beta and Gamma -> Alpha cannot leak
    const selected = reconcileActiveOrganization([orgBeta, orgGamma], storage);
    assert.equal(selected?.id, "org-beta");
    assert.equal(storage.getItem(ACTIVE_ORG_STORAGE_KEY), "org-beta");
  });

  it("preserves valid organization selection during normal authenticated navigation", () => {
    const storage = createMemoryStorage({
      [ACCESS_TOKEN_STORAGE_KEY]: "user-b-jwt",
      [ACTIVE_ORG_STORAGE_KEY]: "org-gamma",
    });

    const selected = reconcileActiveOrganization([orgBeta, orgGamma], storage);
    assert.equal(selected?.id, "org-gamma");
    assert.equal(storage.getItem(ACTIVE_ORG_STORAGE_KEY), "org-gamma");
  });

  it("rejects unauthorized stale org ID if user loses access or reconciles safely to empty", () => {
    const storage = createMemoryStorage({
      [ACTIVE_ORG_STORAGE_KEY]: "org-alpha",
    });

    const fallback = reconcileActiveOrganization([orgBeta], storage);
    assert.equal(fallback?.id, "org-beta");

    const empty = reconcileActiveOrganization([], storage);
    assert.equal(empty, null);
    assert.equal(storage.getItem(ACTIVE_ORG_STORAGE_KEY), null);
  });
});
