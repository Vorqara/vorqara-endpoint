/**
 * Vorqara Endpoint — Shared API Types & DTO Interfaces
 *
 * Source of truth: Backend Prisma Schema and Controller DTOs.
 * Do not invent fields not present in the backend contracts.
 */

// ============================================================================
// Enums
// ============================================================================

export type OrganizationStatus = 'TRIAL' | 'ACTIVE' | 'SUSPENDED' | 'ARCHIVED';

export type EndpointStatus =
  | 'ONLINE'
  | 'OFFLINE'
  | 'ISOLATED'
  | 'QUARANTINED'
  | 'RETIRED';

export type ConnectivityStatus = 'ONLINE' | 'OFFLINE';

export type OperatingSystem = 'WINDOWS' | 'LINUX' | 'MACOS';

export type CommandStatus =
  | 'PENDING'
  | 'RUNNING'
  | 'COMPLETED'
  | 'FAILED'
  | 'UNSUPPORTED';

export type FindingSeverity = 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL';

// ============================================================================
// User & Authentication
// ============================================================================

export interface User {
  id: string;
  firstName: string;
  lastName: string;
  email: string;
  role: string;
  phone: string | null;
  avatarUrl: string | null;
  isActive: boolean;
  isEmailVerified: boolean;
  lastLoginAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface LoginResponse {
  accessToken: string;
  user: User;
}

// ============================================================================
// Organization
// ============================================================================

export interface Organization {
  id: string;
  name: string;
  slug: string;
  description: string | null;
  website: string | null;
  email: string | null;
  phone: string | null;
  country: string | null;
  timezone: string;
  logoUrl: string | null;
  subscriptionPlan: string;
  status: OrganizationStatus;
  createdAt: string;
  updatedAt: string;
  deletedAt: string | null;
}

// ============================================================================
// Endpoint & Inventory
// ============================================================================

export interface Endpoint {
  id: string;
  hostname: string;
  deviceName: string | null;
  operatingSystem: OperatingSystem;
  osVersion: string | null;
  agentVersion: string | null;
  serialNumber: string | null;
  ipAddress: string | null;
  macAddress: string | null;
  username: string | null;
  status: EndpointStatus;
  connectivityStatus: ConnectivityStatus;
  lastSeenAt: string | null;
  registeredAt: string;
  organizationId: string;
  credentialIssuedAt: string;
  credentialRevokedAt: string | null;
  createdAt: string;
  updatedAt: string;
  health?: EndpointHealth | null;
}

export interface DashboardSummary {
  totalEndpoints: number;
  onlineEndpoints: number;
  offlineEndpoints: number;
  isolatedEndpoints: number;
  quarantinedEndpoints: number;
  retiredEndpoints: number;
}

// ============================================================================
// Endpoint Health & Telemetry
// ============================================================================

export interface EndpointHealth {
  id: string;
  endpointId: string;
  cpuUsage: number;
  memoryUsage: number;
  diskUsage: number;
  uptimeSeconds: number;
  defenderEnabled: boolean | null;
  firewallEnabled: boolean | null;
  bitLockerEnabled: boolean | null;
  secureBootEnabled: boolean | null;
  tpmEnabled: boolean | null;
  agentRunning: boolean;
  networkConnected: boolean | null;
  pendingRestart: boolean | null;
  healthScore: number;
  securityScore: number;
  riskScore: number;
  lastCollected: string;
  createdAt: string;
  updatedAt: string;
}

// ============================================================================
// Enrollment Tokens
// ============================================================================

export interface EnrollmentToken {
  id: string;
  organizationId: string;
  name: string;
  maxUses: number;
  usedCount: number;
  isActive: boolean;
  expiresAt: string;
  revokedAt: string | null;
  createdBy: string | null;
  createdAt: string;
}

export interface CreatedEnrollmentToken {
  id: string;
  organizationId: string;
  name: string;
  rawToken: string;
  maxUses: number;
  usedCount: number;
  expiresAt: string;
  createdAt: string;
}

export interface CreateEnrollmentTokenInput {
  name: string;
  maxUses?: number;
  expiresInDays?: number;
}

// ============================================================================
// Endpoint Commands
// ============================================================================

export interface EndpointCommand {
  id: string;
  endpointId: string;
  command: string;
  payload: Record<string, unknown> | null;
  status: CommandStatus;
  output: Record<string, unknown> | unknown[] | null;
  error: string | null;
  exitCode: number | null;
  createdBy: string | null;
  createdAt: string;
  executedAt: string | null;
  endpoint?: Endpoint;
}

export interface QueueCommandInput {
  command:
    | 'GET_SYSTEM_INFO'
    | 'process.list'
    | 'process.terminate'
    | 'powershell.run';
  payload?: Record<string, unknown>;
}

// ============================================================================
// Health Intelligence & Recommendations
// ============================================================================

export interface CalculateHealthInput {
  cpuUsage: number;
  memoryUsage: number;
  diskUsage: number;
  uptimeSeconds: number;
  defenderEnabled: boolean | null;
  firewallEnabled: boolean | null;
  bitlockerEnabled: boolean | null;
  secureBootEnabled: boolean | null;
  tpmEnabled: boolean | null;
  agentRunning: boolean;
  networkConnected: boolean | null;
  pendingRestart: boolean | null;
}

export interface Finding {
  severity: FindingSeverity;
  title: string;
  description: string;
}

export interface Recommendation {
  priority: number;
  title: string;
  description: string;
  estimatedTime: string;
  businessImpact: string;
}

export interface HealthIntelligenceResult {
  healthScore: number;
  securityScore: number;
  riskLevel: FindingSeverity;
  findings: Finding[];
  recommendations: Recommendation[];
}

export interface SecurityRecommendationResult {
  provider: 'disabled' | 'configured';
  recommendations: string[];
  groundedInEvidence: boolean;
  warning?: string;
}
