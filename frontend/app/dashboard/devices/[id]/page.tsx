"use client";

import React, { useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import axios from "axios";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  AlertTriangle,
  ArrowLeft,
  Building2,
  Calendar,
  CheckCircle2,
  Clock,
  Globe,
  Hash,
  KeyRound,
  Laptop,
  Monitor,
  Network,
  RefreshCw,
  ShieldOff,
  User as UserIcon,
} from "lucide-react";
import { api, Endpoint, EndpointHealth } from "@/lib/api";
import { useDashboard } from "@/lib/context/dashboard-context";
import {
  EndpointStatusBadge,
  extractApiErrorMessage,
  formatDateTime,
  formatOsLabel,
  formatRelativeTime,
} from "@/components/dashboard/devices/device-formatters";
import { EndpointTelemetryPanel } from "@/components/dashboard/devices/endpoint-telemetry-panel";
import { EndpointCommandsPanel } from "@/components/dashboard/devices/endpoint-commands-panel";
import { RevokeCredentialsModal } from "@/components/dashboard/devices/revoke-credentials-modal";

export default function EndpointDetailPage() {
  const params = useParams<{ id: string }>();
  const endpointId = Array.isArray(params?.id) ? params.id[0] : params?.id;

  const queryClient = useQueryClient();
  const { activeOrg, activeOrgId, loadingOrgs } = useDashboard();

  const [revokeModalOpen, setRevokeModalOpen] = useState(false);
  const [revokeSuccessMessage, setRevokeSuccessMessage] = useState<string | null>(
    null,
  );
  const [revokeErrorMessage, setRevokeErrorMessage] = useState<string | null>(
    null,
  );

  // 1. Fetch Endpoint Detail (Tenant-Scoped)
  const {
    data: endpoint,
    isLoading: loadingEndpoint,
    isFetching: fetchingEndpoint,
    error: endpointError,
    refetch: refetchEndpoint,
  } = useQuery({
    queryKey: ["endpoint", endpointId, activeOrgId],
    queryFn: async () => {
      const response = await api.get<Endpoint>(`/endpoints/${endpointId}`);
      return response.data;
    },
    enabled: Boolean(activeOrgId && endpointId),
    retry: (failureCount, err) => {
      if (
        axios.isAxiosError(err) &&
        (err.response?.status === 404 || err.response?.status === 403)
      ) {
        return false;
      }
      return failureCount < 1;
    },
  });

  // 2. Fetch Endpoint Health Telemetry (404 treated as unavailable telemetry)
  const {
    data: health,
    isLoading: loadingHealth,
    isFetching: fetchingHealth,
    error: healthError,
    refetch: refetchHealth,
  } = useQuery<EndpointHealth | null>({
    queryKey: ["endpoint-health", endpointId, activeOrgId],
    queryFn: async () => {
      try {
        const response = await api.get<EndpointHealth>(
          `/endpoint-health/${endpointId}`,
        );
        return response.data;
      } catch (err: unknown) {
        if (axios.isAxiosError(err) && err.response?.status === 404) {
          return null;
        }
        throw err;
      }
    },
    enabled: Boolean(activeOrgId && endpointId && endpoint),
    retry: (failureCount, err) => {
      if (
        axios.isAxiosError(err) &&
        (err.response?.status === 404 || err.response?.status === 403)
      ) {
        return false;
      }
      return failureCount < 1;
    },
  });

  // 3. Credential Revocation Mutation
  const revokeMutation = useMutation({
    mutationFn: async () => {
      const response = await api.post<Endpoint>(
        `/endpoints/${endpointId}/revoke-credentials`,
      );
      return response.data;
    },
    onSuccess: async (updatedEndpoint) => {
      setRevokeErrorMessage(null);
      setRevokeModalOpen(false);
      setRevokeSuccessMessage(
        `Device credentials revoked for ${updatedEndpoint.hostname}. Endpoint status is now ${updatedEndpoint.status}.`,
      );

      await Promise.all([
        queryClient.invalidateQueries({
          queryKey: ["endpoint", endpointId, activeOrgId],
        }),
        queryClient.invalidateQueries({
          queryKey: ["endpoints", activeOrgId],
        }),
        queryClient.invalidateQueries({
          queryKey: ["dashboard-summary", activeOrgId],
        }),
      ]);
    },
    onError: (err: unknown) => {
      setRevokeErrorMessage(
        extractApiErrorMessage(err, "Failed to revoke endpoint credentials."),
      );
    },
  });

  const showLoading = loadingOrgs || (Boolean(activeOrgId) && loadingEndpoint);

  const endpointHttpStatus = axios.isAxiosError(endpointError)
    ? endpointError.response?.status
    : undefined;

  const isCredentialRevoked = Boolean(
    endpoint?.credentialRevokedAt || endpoint?.status === "RETIRED",
  );

  function handleRefreshAll() {
    refetchEndpoint();
    if (endpoint) {
      refetchHealth();
    }
  }

  return (
    <div className="space-y-6">
      {/* =====================================================================
          1. TOP NAVIGATION & CONTEXT BAR
      ===================================================================== */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center gap-3">
          <Link
            href="/dashboard/devices"
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-800 bg-[#0F172A] px-3 py-1.5 text-xs font-medium text-slate-300 transition hover:border-slate-700 hover:bg-slate-800 hover:text-white"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            <span>Back to Inventory</span>
          </Link>

          {activeOrg && (
            <div className="hidden items-center gap-1.5 rounded-lg border border-slate-800 bg-slate-900/60 px-3 py-1.5 text-xs text-slate-300 sm:flex">
              <Building2 className="h-3.5 w-3.5 text-[#60A5FA]" />
              <span className="font-semibold text-white">{activeOrg.name}</span>
            </div>
          )}
        </div>

        {endpoint && (
          <button
            type="button"
            onClick={handleRefreshAll}
            disabled={fetchingEndpoint || fetchingHealth}
            className="inline-flex items-center gap-1.5 self-start rounded-lg border border-slate-800 bg-slate-900/80 px-3 py-1.5 text-xs font-medium text-slate-300 transition hover:bg-slate-800 hover:text-white disabled:opacity-50 sm:self-auto"
          >
            <RefreshCw
              className={`h-3.5 w-3.5 text-[#60A5FA] ${
                fetchingEndpoint || fetchingHealth ? "animate-spin" : ""
              }`}
            />
            <span>
              {fetchingEndpoint || fetchingHealth ? "Refreshing..." : "Refresh"}
            </span>
          </button>
        )}
      </div>

      {/* =====================================================================
          2. NO ACTIVE ORGANIZATION STATE
      ===================================================================== */}
      {!loadingOrgs && !activeOrgId && (
        <div className="rounded-2xl border border-dashed border-slate-800 bg-[#0F172A]/60 p-10 text-center">
          <Building2 className="mx-auto h-8 w-8 text-slate-500" />
          <h2 className="mt-3 text-sm font-semibold text-white">
            No Active Organization Selected
          </h2>
          <p className="mt-1 text-xs text-slate-400">
            Select an organization in the sidebar to inspect its endpoints.
          </p>
        </div>
      )}

      {/* =====================================================================
          3. LOADING SKELETON
      ===================================================================== */}
      {showLoading && (
        <div className="space-y-6 animate-pulse">
          <div className="h-44 rounded-xl border border-slate-800 bg-[#0F172A] p-6" />
          <div className="h-52 rounded-xl border border-slate-800 bg-[#0F172A] p-6" />
        </div>
      )}

      {/* =====================================================================
          4. ENDPOINT FETCH ERRORS (404 / 403 / GENERIC)
      ===================================================================== */}
      {!showLoading && activeOrgId && endpointError && (
        <div className="rounded-2xl border border-slate-800 bg-[#0F172A] p-10 text-center shadow-xl">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-xl border border-rose-500/30 bg-rose-500/10 text-rose-400">
            <AlertTriangle className="h-6 w-6" />
          </div>
          <h1 className="mt-4 text-base font-semibold text-white">
            {endpointHttpStatus === 404
              ? "Endpoint Not Found"
              : endpointHttpStatus === 403
              ? "Access Denied"
              : "Failed to Load Endpoint Details"}
          </h1>
          <p className="mx-auto mt-1.5 max-w-md text-xs text-slate-400">
            {endpointHttpStatus === 404
              ? "This endpoint does not exist or does not belong to the currently active organization."
              : endpointHttpStatus === 403
              ? extractApiErrorMessage(
                  endpointError,
                  "You do not have permission or organization membership to view this endpoint.",
                )
              : extractApiErrorMessage(
                  endpointError,
                  "An unexpected error occurred while retrieving device details.",
                )}
          </p>
          <div className="mt-6 flex items-center justify-center gap-3">
            <Link
              href="/dashboard/devices"
              className="rounded-lg border border-slate-700 bg-slate-800 px-4 py-2 text-xs font-medium text-slate-200 transition hover:bg-slate-700"
            >
              Return to Inventory
            </Link>
            {endpointHttpStatus !== 404 && endpointHttpStatus !== 403 && (
              <button
                type="button"
                onClick={() => refetchEndpoint()}
                className="rounded-lg bg-[#2563EB] px-4 py-2 text-xs font-semibold text-white transition hover:bg-[#1D4ED8]"
              >
                Retry
              </button>
            )}
          </div>
        </div>
      )}

      {/* =====================================================================
          5. MAIN ENDPOINT DETAIL CONTENT
      ===================================================================== */}
      {!showLoading && activeOrgId && endpoint && (
        <>
          {/* Revocation Success Feedback Banner */}
          {revokeSuccessMessage && (
            <div className="flex items-center justify-between gap-3 rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-4 text-xs text-emerald-200">
              <div className="flex items-center gap-2.5">
                <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-400" />
                <span>{revokeSuccessMessage}</span>
              </div>
              <button
                type="button"
                onClick={() => setRevokeSuccessMessage(null)}
                className="text-[11px] font-medium text-emerald-300 underline hover:text-white"
              >
                Dismiss
              </button>
            </div>
          )}

          {/* -----------------------------------------------------------------
              DEVICE IDENTITY, METADATA & CREDENTIAL MANAGEMENT
          ----------------------------------------------------------------- */}
          <section className="rounded-xl border border-slate-800 bg-[#0F172A] p-6 shadow-xl">
            <div className="flex flex-col gap-4 border-b border-slate-800/80 pb-5 lg:flex-row lg:items-center lg:justify-between">
              <div className="flex items-start gap-4">
                <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl border border-[#2563EB]/30 bg-[#2563EB]/15 text-[#60A5FA]">
                  <Monitor className="h-6 w-6" />
                </div>
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2.5">
                    <h1 className="truncate text-lg font-bold tracking-tight text-white sm:text-xl">
                      {endpoint.hostname}
                    </h1>
                    <EndpointStatusBadge status={endpoint.status} />
                  </div>
                  <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-400">
                    {endpoint.deviceName && (
                      <span>
                        Device Name:{" "}
                        <strong className="font-medium text-slate-200">
                          {endpoint.deviceName}
                        </strong>
                      </span>
                    )}
                    <span className="font-mono text-[11px] text-slate-500">
                      ID: {endpoint.id}
                    </span>
                  </div>
                </div>
              </div>

              {/* Credential Revocation Action */}
              <div className="flex flex-wrap items-center gap-2.5">
                {isCredentialRevoked ? (
                  <div className="inline-flex items-center gap-2 rounded-lg border border-rose-500/30 bg-rose-500/10 px-3.5 py-2 text-xs font-medium text-rose-300">
                    <ShieldOff className="h-4 w-4 text-rose-400" />
                    <span>
                      Credentials Revoked
                      {endpoint.credentialRevokedAt
                        ? ` (${formatRelativeTime(endpoint.credentialRevokedAt)})`
                        : ""}
                    </span>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => {
                      setRevokeErrorMessage(null);
                      setRevokeModalOpen(true);
                    }}
                    className="inline-flex items-center gap-2 rounded-lg border border-rose-500/40 bg-rose-500/10 px-3.5 py-2 text-xs font-semibold text-rose-300 transition hover:bg-rose-500/20 hover:text-rose-200"
                  >
                    <ShieldOff className="h-4 w-4" />
                    <span>Revoke Device Credentials</span>
                  </button>
                )}
              </div>
            </div>

            {/* Metadata Grid */}
            <div className="mt-5 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
              {/* OS & Version */}
              <div className="rounded-lg border border-slate-800/80 bg-slate-900/40 p-3.5">
                <div className="flex items-center gap-1.5 text-[11px] font-medium text-slate-400">
                  <Laptop className="h-3.5 w-3.5 text-[#60A5FA]" />
                  <span>Operating System</span>
                </div>
                <div className="mt-1.5 text-xs font-semibold text-white">
                  {endpoint.osVersion || formatOsLabel(endpoint.operatingSystem)}
                </div>
                <div className="mt-0.5 text-[11px] text-slate-400">
                  Platform: {formatOsLabel(endpoint.operatingSystem)}
                </div>
              </div>

              {/* Agent & Serial */}
              <div className="rounded-lg border border-slate-800/80 bg-slate-900/40 p-3.5">
                <div className="flex items-center gap-1.5 text-[11px] font-medium text-slate-400">
                  <Hash className="h-3.5 w-3.5 text-[#60A5FA]" />
                  <span>Agent &amp; Hardware</span>
                </div>
                <div className="mt-1.5 text-xs font-semibold text-white">
                  {endpoint.agentVersion
                    ? `Vorqara Agent v${endpoint.agentVersion}`
                    : "Agent version unavailable"}
                </div>
                <div className="mt-0.5 truncate font-mono text-[11px] text-slate-400">
                  Serial: {endpoint.serialNumber || "—"}
                </div>
              </div>

              {/* Network Identity */}
              <div className="rounded-lg border border-slate-800/80 bg-slate-900/40 p-3.5">
                <div className="flex items-center gap-1.5 text-[11px] font-medium text-slate-400">
                  <Globe className="h-3.5 w-3.5 text-[#60A5FA]" />
                  <span>Network Identity</span>
                </div>
                <div className="mt-1.5 font-mono text-xs font-semibold text-white">
                  {endpoint.ipAddress || "IP unavailable"}
                </div>
                <div className="mt-0.5 flex items-center gap-1 font-mono text-[11px] text-slate-400">
                  <Network className="h-3 w-3 text-slate-500" />
                  <span>{endpoint.macAddress || "MAC unavailable"}</span>
                </div>
              </div>

              {/* Logged-in User */}
              <div className="rounded-lg border border-slate-800/80 bg-slate-900/40 p-3.5">
                <div className="flex items-center gap-1.5 text-[11px] font-medium text-slate-400">
                  <UserIcon className="h-3.5 w-3.5 text-[#60A5FA]" />
                  <span>Active User</span>
                </div>
                <div className="mt-1.5 text-xs font-semibold text-white">
                  {endpoint.username || "Unavailable"}
                </div>
                <div className="mt-0.5 text-[11px] text-slate-400">
                  Last reported OS session
                </div>
              </div>

              {/* Last Seen */}
              <div className="rounded-lg border border-slate-800/80 bg-slate-900/40 p-3.5">
                <div className="flex items-center gap-1.5 text-[11px] font-medium text-slate-400">
                  <Clock className="h-3.5 w-3.5 text-[#60A5FA]" />
                  <span>Last Seen</span>
                </div>
                <div className="mt-1.5 text-xs font-semibold text-white">
                  {formatRelativeTime(endpoint.lastSeenAt)}
                </div>
                <div className="mt-0.5 text-[11px] text-slate-400">
                  {formatDateTime(endpoint.lastSeenAt)}
                </div>
              </div>

              {/* Registered At */}
              <div className="rounded-lg border border-slate-800/80 bg-slate-900/40 p-3.5">
                <div className="flex items-center gap-1.5 text-[11px] font-medium text-slate-400">
                  <Calendar className="h-3.5 w-3.5 text-[#60A5FA]" />
                  <span>Registered</span>
                </div>
                <div className="mt-1.5 text-xs font-semibold text-white">
                  {formatRelativeTime(endpoint.registeredAt)}
                </div>
                <div className="mt-0.5 text-[11px] text-slate-400">
                  {formatDateTime(endpoint.registeredAt)}
                </div>
              </div>

              {/* Credential Issuance & Revocation Status */}
              <div className="rounded-lg border border-slate-800/80 bg-slate-900/40 p-3.5 sm:col-span-2">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5 text-[11px] font-medium text-slate-400">
                    <KeyRound className="h-3.5 w-3.5 text-[#60A5FA]" />
                    <span>Device Credential Lifecycle</span>
                  </div>
                  <span
                    className={`rounded-full border px-2 py-0.5 text-[10px] font-medium ${
                      isCredentialRevoked
                        ? "border-rose-500/30 bg-rose-500/10 text-rose-300"
                        : "border-emerald-500/30 bg-emerald-500/10 text-emerald-300"
                    }`}
                  >
                    {isCredentialRevoked ? "Revoked" : "Active"}
                  </span>
                </div>
                <div className="mt-2 grid grid-cols-1 gap-1 text-[11px] text-slate-300 sm:grid-cols-2">
                  <div>
                    <span className="text-slate-500">Issued: </span>
                    <span>{formatDateTime(endpoint.credentialIssuedAt)}</span>
                  </div>
                  <div>
                    <span className="text-slate-500">Revoked: </span>
                    <span
                      className={
                        endpoint.credentialRevokedAt
                          ? "font-medium text-rose-300"
                          : "text-slate-400"
                      }
                    >
                      {endpoint.credentialRevokedAt
                        ? formatDateTime(endpoint.credentialRevokedAt)
                        : "Not revoked"}
                    </span>
                  </div>
                </div>
              </div>
            </div>
          </section>

          {/* -----------------------------------------------------------------
              TELEMETRY & SECURITY POSTURE
          ----------------------------------------------------------------- */}
          <EndpointTelemetryPanel
            health={health}
            isLoading={loadingHealth}
            isFetching={fetchingHealth}
            error={healthError}
            onRetry={() => refetchHealth()}
          />

          {/* -----------------------------------------------------------------
              COMMAND MANAGEMENT & DEFERRED RESPONSE NOTICE
          ----------------------------------------------------------------- */}
          <EndpointCommandsPanel key={endpoint.id} endpoint={endpoint} />

          {/* -----------------------------------------------------------------
              REVOCATION CONFIRMATION MODAL
          ----------------------------------------------------------------- */}
          <RevokeCredentialsModal
            endpoint={endpoint}
            isOpen={revokeModalOpen}
            isPending={revokeMutation.isPending}
            errorMessage={revokeErrorMessage}
            onClose={() => {
              if (!revokeMutation.isPending) {
                setRevokeModalOpen(false);
              }
            }}
            onConfirm={() => revokeMutation.mutate()}
          />
        </>
      )}
    </div>
  );
}
