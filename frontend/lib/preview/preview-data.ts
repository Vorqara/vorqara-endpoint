import type { Endpoint, EndpointHealth, EnrollmentToken, Organization, User } from "@/lib/api";

const now = Date.now();
const iso = (minutesAgo: number) => new Date(now - minutesAgo * 60_000).toISOString();
const future = (days: number) => new Date(now + days * 86_400_000).toISOString();

export const PREVIEW_USER: User = {
  id: "demo-user-001",
  firstName: "Preview",
  lastName: "Administrator",
  email: "preview.admin@vorqara.example",
  role: "SUPER_ADMIN",
  phone: null,
  avatarUrl: null,
  isActive: true,
  isEmailVerified: true,
  lastLoginAt: iso(5),
  createdAt: iso(60 * 24 * 30),
  updatedAt: iso(5),
};

export const PREVIEW_ORGANIZATION: Organization = {
  id: "demo-org-001",
  name: "Vorqara Demo Workspace",
  slug: "vorqara-demo",
  description: "Synthetic data for the read-only product preview.",
  website: null,
  email: "it@vorqara.example",
  phone: null,
  country: "Nigeria",
  timezone: "Africa/Lagos",
  logoUrl: null,
  subscriptionPlan: "BETA",
  status: "ACTIVE",
  createdAt: iso(60 * 24 * 30),
  updatedAt: iso(10),
  deletedAt: null,
};

export const PREVIEW_ENDPOINTS: Endpoint[] = [
  {
    id: "demo-endpoint-001",
    hostname: "VQ-LAG-WS-014",
    deviceName: "Finance Workstation 014",
    operatingSystem: "WINDOWS",
    osVersion: "Windows 11 Pro 24H2",
    agentVersion: "0.1.0-beta",
    serialNumber: "DEMO-SN-014",
    ipAddress: "192.0.2.14",
    macAddress: "02:00:00:00:00:14",
    username: "analyst.demo",
    status: "ONLINE",
    connectivityStatus: "ONLINE",
    lastSeenAt: iso(2),
    registeredAt: iso(60 * 24 * 12),
    organizationId: PREVIEW_ORGANIZATION.id,
    credentialIssuedAt: iso(60 * 24 * 12),
    credentialRevokedAt: null,
    createdAt: iso(60 * 24 * 12),
    updatedAt: iso(2),
  },
  {
    id: "demo-endpoint-002",
    hostname: "VQ-LAG-LT-022",
    deviceName: "Operations Laptop 022",
    operatingSystem: "WINDOWS",
    osVersion: "Windows 10 Enterprise 22H2",
    agentVersion: "0.1.0-beta",
    serialNumber: "DEMO-SN-022",
    ipAddress: "192.0.2.22",
    macAddress: "02:00:00:00:00:22",
    username: "ops.demo",
    status: "OFFLINE",
    connectivityStatus: "OFFLINE",
    lastSeenAt: iso(95),
    registeredAt: iso(60 * 24 * 8),
    organizationId: PREVIEW_ORGANIZATION.id,
    credentialIssuedAt: iso(60 * 24 * 8),
    credentialRevokedAt: null,
    createdAt: iso(60 * 24 * 8),
    updatedAt: iso(95),
  },
  {
    id: "demo-endpoint-003",
    hostname: "VQ-ABJ-WS-003",
    deviceName: "Security Test Workstation",
    operatingSystem: "WINDOWS",
    osVersion: "Windows 11 Pro 24H2",
    agentVersion: "0.1.0-beta",
    serialNumber: "DEMO-SN-003",
    ipAddress: "192.0.2.33",
    macAddress: "02:00:00:00:00:33",
    username: "security.demo",
    status: "ONLINE",
    connectivityStatus: "ONLINE",
    lastSeenAt: iso(1),
    registeredAt: iso(60 * 24 * 4),
    organizationId: PREVIEW_ORGANIZATION.id,
    credentialIssuedAt: iso(60 * 24 * 4),
    credentialRevokedAt: null,
    createdAt: iso(60 * 24 * 4),
    updatedAt: iso(1),
  },
];

export const PREVIEW_HEALTH: EndpointHealth[] = [
  {
    id: "demo-health-001",
    endpointId: "demo-endpoint-001",
    cpuUsage: 24,
    memoryUsage: 63,
    diskUsage: 71,
    uptimeSeconds: 60 * 60 * 24 * 3,
    defenderEnabled: true,
    firewallEnabled: true,
    bitLockerEnabled: true,
    secureBootEnabled: true,
    tpmEnabled: true,
    agentRunning: true,
    networkConnected: true,
    pendingRestart: false,
    healthScore: 94,
    securityScore: 96,
    riskScore: 4,
    lastCollected: iso(2),
    createdAt: iso(2),
    updatedAt: iso(2),
  },
  {
    id: "demo-health-002",
    endpointId: "demo-endpoint-002",
    cpuUsage: 12,
    memoryUsage: 48,
    diskUsage: 82,
    uptimeSeconds: 60 * 60 * 24 * 6,
    defenderEnabled: true,
    firewallEnabled: true,
    bitLockerEnabled: false,
    secureBootEnabled: true,
    tpmEnabled: true,
    agentRunning: false,
    networkConnected: false,
    pendingRestart: true,
    healthScore: 62,
    securityScore: 58,
    riskScore: 42,
    lastCollected: iso(95),
    createdAt: iso(95),
    updatedAt: iso(95),
  },
  {
    id: "demo-health-003",
    endpointId: "demo-endpoint-003",
    cpuUsage: 41,
    memoryUsage: 72,
    diskUsage: 54,
    uptimeSeconds: 60 * 60 * 18,
    defenderEnabled: true,
    firewallEnabled: false,
    bitLockerEnabled: true,
    secureBootEnabled: true,
    tpmEnabled: true,
    agentRunning: true,
    networkConnected: true,
    pendingRestart: null,
    healthScore: 78,
    securityScore: 74,
    riskScore: 26,
    lastCollected: iso(1),
    createdAt: iso(1),
    updatedAt: iso(1),
  },
];

export const PREVIEW_ENROLLMENT_TOKENS: EnrollmentToken[] = [
  {
    id: "demo-token-001",
    organizationId: PREVIEW_ORGANIZATION.id,
    name: "Windows Beta Testers",
    maxUses: 25,
    usedCount: 8,
    isActive: true,
    expiresAt: future(14),
    revokedAt: null,
    createdBy: PREVIEW_USER.id,
    createdAt: iso(60 * 24 * 3),
  },
  {
    id: "demo-token-002",
    organizationId: PREVIEW_ORGANIZATION.id,
    name: "IT Lab Pilot",
    maxUses: 10,
    usedCount: 10,
    isActive: false,
    expiresAt: iso(60 * 24),
    revokedAt: null,
    createdBy: PREVIEW_USER.id,
    createdAt: iso(60 * 24 * 20),
  },
];

const PREVIEW_INVITATIONS = [
  {
    id: "demo-invitation-001",
    email: "it.manager@vorqara.example",
    role: "ADMIN",
    status: "PENDING",
    expiresAt: future(5),
    createdAt: iso(60 * 4),
  },
];

const PREVIEW_AUDIT_EVENTS = [
  {
    id: "demo-audit-001",
    actorType: "USER",
    eventType: "ENDPOINT_HEARTBEAT_RECEIVED",
    targetType: "ENDPOINT",
    targetId: "demo-endpoint-001",
    outcome: "SUCCESS",
    details: null,
    createdAt: iso(2),
  },
  {
    id: "demo-audit-002",
    actorType: "USER",
    eventType: "ENROLLMENT_TOKEN_CREATED",
    targetType: "ENROLLMENT_TOKEN",
    targetId: "demo-token-001",
    outcome: "SUCCESS",
    details: null,
    createdAt: iso(60 * 24 * 3),
  },
];

export function previewDataForUrl(url: string): unknown {
  const path = url.split("?")[0].replace(/^\\/api(?=\\/)/, "");
  if (path === "/endpoints/dashboard/summary") {
    return {
      totalEndpoints: 3,
      onlineEndpoints: 2,
      offlineEndpoints: 1,
      isolatedEndpoints: 0,
      quarantinedEndpoints: 0,
      retiredEndpoints: 0,
    };
  }
  if (path === "/endpoints") return PREVIEW_ENDPOINTS;
  if (path === "/endpoint-health") return PREVIEW_HEALTH;
  if (/^\\/organizations\\/[^/]+\\/enrollment-tokens$/.test(path)) {
    return PREVIEW_ENROLLMENT_TOKENS;
  }
  if (path === "/users") return [PREVIEW_USER];
  if (/^\\/organizations\\/[^/]+\\/invitations$/.test(path)) {
    return PREVIEW_INVITATIONS;
  }
  if (path === "/security-audit") return PREVIEW_AUDIT_EVENTS;
  return [];
}
