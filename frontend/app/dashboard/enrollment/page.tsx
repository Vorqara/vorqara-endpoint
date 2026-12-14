"use client";

import React, { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  AlertTriangle,
  Ban,
  Building2,
  Calendar,
  CheckCircle2,
  Clock,
  Info,
  KeyRound,
  Plus,
  RefreshCw,
  Search,
  ShieldCheck,
  X,
} from "lucide-react";
import {
  api,
  CreatedEnrollmentToken,
  CreateEnrollmentTokenInput,
  EnrollmentToken,
  Organization,
} from "@/lib/api";
import { useDashboard } from "@/lib/context/dashboard-context";
import {
  extractApiErrorMessage,
  formatDateTime,
} from "@/components/dashboard/devices/device-formatters";
import {
  ComputedTokenStatus,
  formatExpiryCountdown,
  getTokenStatus,
  TokenStatusBadge,
} from "@/components/dashboard/enrollment/token-utils";
import { CreateTokenModal } from "@/components/dashboard/enrollment/create-token-modal";
import { RevealTokenModal } from "@/components/dashboard/enrollment/reveal-token-modal";
import { RevokeTokenModal } from "@/components/dashboard/enrollment/revoke-token-modal";

type TokenFilter = "ALL" | ComputedTokenStatus;

const TOKEN_FILTERS: { value: TokenFilter; label: string }[] = [
  { value: "ALL", label: "All" },
  { value: "ACTIVE", label: "Active" },
  { value: "CONSUMED", label: "Consumed" },
  { value: "EXPIRED", label: "Expired" },
  { value: "REVOKED", label: "Revoked" },
];

interface EnrollmentPortalContentProps {
  activeOrgId: string;
  activeOrg: Organization | null;
}

function EnrollmentPortalContent({
  activeOrgId,
  activeOrg,
}: EnrollmentPortalContentProps) {
  const queryClient = useQueryClient();

  const [searchQuery, setSearchQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState<TokenFilter>("ALL");

  const [createModalOpen, setCreateModalOpen] = useState(false);
  const [createErrorMessage, setCreateErrorMessage] = useState<string | null>(
    null,
  );

  // Ephemeral in-memory only: cleared on modal close or organization switch.
  const [revealedToken, setRevealedToken] =
    useState<CreatedEnrollmentToken | null>(null);

  const [tokenToRevoke, setTokenToRevoke] = useState<EnrollmentToken | null>(
    null,
  );
  const [revokeErrorMessage, setRevokeErrorMessage] = useState<string | null>(
    null,
  );
  const [actionSuccessMessage, setActionSuccessMessage] = useState<
    string | null
  >(null);

  // 1. Fetch organization-scoped enrollment token metadata (never includes hashes or rawToken)
  const {
    data: tokens = [],
    isLoading,
    isFetching,
    error,
    refetch,
  } = useQuery({
    queryKey: ["enrollment-tokens", activeOrgId],
    queryFn: async () => {
      const response = await api.get<EnrollmentToken[]>(
        `/organizations/${activeOrgId}/enrollment-tokens`,
      );
      return response.data;
    },
  });

  // 2. Generate enrollment token mutation
  const createMutation = useMutation({
    mutationFn: async (input: CreateEnrollmentTokenInput) => {
      const response = await api.post<CreatedEnrollmentToken>(
        `/organizations/${activeOrgId}/enrollment-tokens`,
        input,
      );
      return response.data;
    },
    onSuccess: async (created) => {
      setCreateErrorMessage(null);
      setCreateModalOpen(false);
      setRevealedToken(created);
      setActionSuccessMessage(
        `Enrollment token "${created.name}" created. Copy the token from the security dialog before closing.`,
      );
      await queryClient.invalidateQueries({
        queryKey: ["enrollment-tokens", activeOrgId],
      });
    },
    onError: (err: unknown) => {
      setCreateErrorMessage(
        extractApiErrorMessage(err, "Failed to generate enrollment token."),
      );
    },
  });

  // 3. Revoke enrollment token mutation
  const revokeMutation = useMutation({
    mutationFn: async (tokenId: string) => {
      const response = await api.delete<{
        id: string;
        isActive: boolean;
        revokedAt: string;
      }>(`/organizations/${activeOrgId}/enrollment-tokens/${tokenId}`);
      return response.data;
    },
    onSuccess: async () => {
      const revokedName = tokenToRevoke?.name || "token";
      setRevokeErrorMessage(null);
      setTokenToRevoke(null);
      setActionSuccessMessage(
        `Enrollment token "${revokedName}" has been revoked.`,
      );
      await queryClient.invalidateQueries({
        queryKey: ["enrollment-tokens", activeOrgId],
      });
    },
    onError: (err: unknown) => {
      setRevokeErrorMessage(
        extractApiErrorMessage(err, "Failed to revoke enrollment token."),
      );
    },
  });

  // Compute summary metrics & annotated tokens from real backend records
  const { enrichedTokens, summary } = useMemo(() => {
    const counts: Record<TokenFilter, number> = {
      ALL: tokens.length,
      ACTIVE: 0,
      CONSUMED: 0,
      EXPIRED: 0,
      REVOKED: 0,
    };

    let totalEnrollmentsUsed = 0;
    const annotated: { token: EnrollmentToken; computedStatus: ComputedTokenStatus }[] = [];

    for (const token of tokens) {
      const computedStatus = getTokenStatus(token);
      counts[computedStatus] += 1;
      totalEnrollmentsUsed += token.usedCount;
      annotated.push({ token, computedStatus });
    }

    return {
      enrichedTokens: annotated,
      summary: {
        ...counts,
        totalEnrollmentsUsed,
        inactiveCount: counts.CONSUMED + counts.EXPIRED + counts.REVOKED,
      },
    };
  }, [tokens]);

  const filteredTokens = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();

    return enrichedTokens.filter(({ token, computedStatus }) => {
      if (statusFilter !== "ALL" && computedStatus !== statusFilter) {
        return false;
      }

      if (!query) return true;

      return (
        token.name.toLowerCase().includes(query) ||
        token.id.toLowerCase().includes(query)
      );
    });
  }, [enrichedTokens, searchQuery, statusFilter]);

  const hasActiveFilters =
    searchQuery.trim().length > 0 || statusFilter !== "ALL";

  function clearFilters() {
    setSearchQuery("");
    setStatusFilter("ALL");
  }

  return (
    <div className="space-y-6">
      {/* =====================================================================
          1. HEADER & PRIMARY ACTION
      ===================================================================== */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-white sm:text-2xl">
            Device Enrollment
          </h1>
          <p className="text-xs text-slate-400">
            Generate, monitor, and revoke cryptographically secure enrollment tokens for{" "}
            <span className="font-medium text-slate-200">
              {activeOrg?.name || "this organization"}
            </span>
            .
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={() => refetch()}
            disabled={isFetching}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-800 bg-slate-900/80 px-3 py-2 text-xs font-medium text-slate-300 transition hover:bg-slate-800 hover:text-white disabled:opacity-50"
          >
            <RefreshCw
              className={`h-3.5 w-3.5 text-[#60A5FA] ${
                isFetching ? "animate-spin" : ""
              }`}
            />
            <span>{isFetching ? "Refreshing..." : "Refresh"}</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setCreateErrorMessage(null);
              setCreateModalOpen(true);
            }}
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#2563EB] px-4 py-2 text-xs font-semibold text-white shadow-lg shadow-[#2563EB]/25 transition hover:bg-[#1D4ED8]"
          >
            <Plus className="h-4 w-4" />
            <span>Generate Enrollment Token</span>
          </button>
        </div>
      </div>

      {/* =====================================================================
          2. ACTION FEEDBACK / ERROR BANNERS
      ===================================================================== */}
      {actionSuccessMessage && (
        <div className="flex items-center justify-between gap-3 rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-4 text-xs text-emerald-200">
          <div className="flex items-center gap-2.5">
            <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-400" />
            <span>{actionSuccessMessage}</span>
          </div>
          <button
            type="button"
            onClick={() => setActionSuccessMessage(null)}
            className="text-[11px] font-medium text-emerald-300 underline hover:text-white"
          >
            Dismiss
          </button>
        </div>
      )}

      {error && (
        <div className="flex flex-col gap-3 rounded-xl border border-rose-900/50 bg-rose-950/30 p-4 text-xs text-rose-300 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-3">
            <AlertTriangle className="h-4 w-4 shrink-0 text-rose-400" />
            <span>
              {extractApiErrorMessage(
                error,
                "Failed to load enrollment tokens. Verify active session and permissions.",
              )}
            </span>
          </div>
          <button
            type="button"
            onClick={() => refetch()}
            className="self-start rounded-lg bg-rose-900/40 px-3 py-1.5 text-xs font-medium text-rose-200 transition hover:bg-rose-900/60 sm:self-auto"
          >
            Retry
          </button>
        </div>
      )}

      {/* =====================================================================
          3. ENROLLMENT OVERVIEW KPI STRIP
      ===================================================================== */}
      {isLoading ? (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {[1, 2, 3, 4].map((i) => (
            <div
              key={i}
              className="h-24 animate-pulse rounded-xl border border-slate-800 bg-[#0F172A] p-4"
            />
          ))}
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <div className="rounded-xl border border-slate-800 bg-[#0F172A] p-4 shadow-lg">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-slate-400">
                Total Tokens
              </span>
              <KeyRound className="h-4 w-4 text-[#60A5FA]" />
            </div>
            <div className="mt-2 text-2xl font-bold text-white">
              {summary.ALL}
            </div>
            <div className="mt-1 text-[10px] text-slate-400">
              Issued for this organization
            </div>
          </div>

          <div className="rounded-xl border border-slate-800 bg-[#0F172A] p-4 shadow-lg">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-slate-400">
                Active Tokens
              </span>
              <ShieldCheck className="h-4 w-4 text-emerald-400" />
            </div>
            <div className="mt-2 text-2xl font-bold text-emerald-400">
              {summary.ACTIVE}
            </div>
            <div className="mt-1 text-[10px] text-slate-400">
              Valid for immediate enrollment
            </div>
          </div>

          <div className="rounded-xl border border-slate-800 bg-[#0F172A] p-4 shadow-lg">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-slate-400">
                Devices Enrolled
              </span>
              <CheckCircle2 className="h-4 w-4 text-[#60A5FA]" />
            </div>
            <div className="mt-2 text-2xl font-bold text-white">
              {summary.totalEnrollmentsUsed}
            </div>
            <div className="mt-1 text-[10px] text-slate-400">
              Total token redemptions recorded
            </div>
          </div>

          <div className="rounded-xl border border-slate-800 bg-[#0F172A] p-4 shadow-lg">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-slate-400">
                Closed / Revoked
              </span>
              <Ban className="h-4 w-4 text-slate-400" />
            </div>
            <div className="mt-2 text-2xl font-bold text-slate-300">
              {summary.inactiveCount}
            </div>
            <div className="mt-1 text-[10px] text-slate-400">
              {summary.CONSUMED} consumed • {summary.EXPIRED} expired •{" "}
              {summary.REVOKED} revoked
            </div>
          </div>
        </div>
      )}

      {/* =====================================================================
          4. SECURITY ARCHITECTURE NOTICE
      ===================================================================== */}
      <div className="flex items-start gap-3 rounded-xl border border-slate-800 bg-[#0F172A]/80 p-4 text-xs text-slate-300">
        <Info className="mt-0.5 h-4 w-4 shrink-0 text-[#60A5FA]" />
        <div className="space-y-1 text-[11px] leading-relaxed text-slate-400">
          <span className="font-semibold text-slate-200">
            Zero-Plaintext Token Storage:
          </span>{" "}
          Enrollment tokens are hashed with SHA-256 on the backend prior to storage. Existing tokens can only display metadata (`usedCount`, `maxUses`, `expiresAt`, `revokedAt`) and cannot reveal their raw secret again after initial generation.
        </div>
      </div>

      {/* =====================================================================
          5. SEARCH & STATUS FILTER CONTROLS
      ===================================================================== */}
      <div className="rounded-xl border border-slate-800 bg-[#0F172A] p-4 shadow-lg">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <div className="relative flex-1 lg:max-w-sm">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search by token label or ID..."
              aria-label="Search enrollment tokens"
              className="w-full rounded-lg border border-slate-800 bg-[#0B1120] py-2 pl-9 pr-9 text-xs text-slate-100 placeholder:text-slate-500 focus:border-[#2563EB] focus:outline-none focus:ring-1 focus:ring-[#2563EB]"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery("")}
                aria-label="Clear token search"
                className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded p-0.5 text-slate-500 hover:bg-slate-800 hover:text-slate-300"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div
              className="flex flex-wrap items-center gap-1.5"
              role="group"
              aria-label="Filter tokens by status"
            >
              {TOKEN_FILTERS.map((filter) => {
                const isActive = statusFilter === filter.value;
                const count = summary[filter.value];

                return (
                  <button
                    key={filter.value}
                    type="button"
                    onClick={() => setStatusFilter(filter.value)}
                    className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium transition ${
                      isActive
                        ? "border-[#2563EB] bg-[#2563EB]/20 text-[#60A5FA]"
                        : "border-slate-800 bg-slate-900/60 text-slate-400 hover:border-slate-700 hover:text-slate-200"
                    }`}
                  >
                    <span>{filter.label}</span>
                    <span
                      className={`rounded px-1.5 py-0.2 text-[10px] ${
                        isActive
                          ? "bg-[#2563EB]/30 text-blue-200"
                          : "bg-slate-800 text-slate-400"
                      }`}
                    >
                      {count}
                    </span>
                  </button>
                );
              })}
            </div>

            {hasActiveFilters && (
              <button
                type="button"
                onClick={clearFilters}
                className="inline-flex items-center gap-1 rounded-lg border border-slate-800 bg-slate-900/40 px-2.5 py-1.5 text-xs font-medium text-slate-400 transition hover:border-slate-700 hover:text-white"
              >
                <X className="h-3.5 w-3.5" />
                <span>Clear</span>
              </button>
            )}
          </div>
        </div>
      </div>

      {/* =====================================================================
          6. LOADING, EMPTY & TOKEN TABLE / CARDS
      ===================================================================== */}
      {isLoading && (
        <div className="overflow-hidden rounded-xl border border-slate-800 bg-[#0F172A]">
          <div className="divide-y divide-slate-800/80">
            {[1, 2, 3].map((row) => (
              <div
                key={row}
                className="flex items-center justify-between gap-4 px-5 py-4 animate-pulse"
              >
                <div className="space-y-2">
                  <div className="h-3.5 w-44 rounded bg-slate-800" />
                  <div className="h-2.5 w-28 rounded bg-slate-800" />
                </div>
                <div className="h-5 w-20 rounded-full bg-slate-800" />
                <div className="hidden h-3 w-24 rounded bg-slate-800 md:block" />
                <div className="h-7 w-16 rounded-lg bg-slate-800" />
              </div>
            ))}
          </div>
        </div>
      )}

      {!isLoading && !error && tokens.length === 0 && (
        <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-slate-800 bg-[#0F172A]/60 p-12 text-center">
          <div className="flex h-14 w-14 items-center justify-center rounded-2xl border border-[#2563EB]/30 bg-[#2563EB]/15 text-[#60A5FA]">
            <KeyRound className="h-7 w-7" />
          </div>
          <h2 className="mt-4 text-base font-semibold text-white">
            No Enrollment Tokens Created Yet
          </h2>
          <p className="mt-1.5 max-w-md text-xs text-slate-400">
            Generate a scoped enrollment token to provision Windows endpoints securely into{" "}
            <span className="font-medium text-slate-200">
              {activeOrg?.name || "this organization"}
            </span>
            .
          </p>
          <button
            type="button"
            onClick={() => {
              setCreateErrorMessage(null);
              setCreateModalOpen(true);
            }}
            className="mt-5 inline-flex items-center gap-2 rounded-lg bg-[#2563EB] px-4 py-2 text-xs font-semibold text-white shadow-lg shadow-[#2563EB]/25 transition hover:bg-[#1D4ED8]"
          >
            <Plus className="h-4 w-4" />
            <span>Generate First Token</span>
          </button>
        </div>
      )}

      {!isLoading &&
        !error &&
        tokens.length > 0 &&
        filteredTokens.length === 0 && (
          <div className="flex flex-col items-center justify-center rounded-xl border border-slate-800 bg-[#0F172A] p-10 text-center">
            <Search className="h-6 w-6 text-slate-500" />
            <h2 className="mt-3 text-sm font-semibold text-white">
              No Matching Enrollment Tokens
            </h2>
            <p className="mt-1 text-xs text-slate-400">
              Adjust your search text or status filter to view tokens.
            </p>
            <button
              type="button"
              onClick={clearFilters}
              className="mt-4 inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-800 px-3.5 py-1.5 text-xs font-medium text-slate-200 transition hover:bg-slate-700"
            >
              <X className="h-3.5 w-3.5" />
              <span>Clear filters</span>
            </button>
          </div>
        )}

      {!isLoading && !error && filteredTokens.length > 0 && (
        <>
          {/* Desktop Table */}
          <div className="hidden overflow-hidden rounded-xl border border-slate-800 bg-[#0F172A] shadow-xl md:block">
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-left">
                <thead>
                  <tr className="border-b border-slate-800 bg-slate-900/70 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                    <th className="px-5 py-3.5">Token Label</th>
                    <th className="px-4 py-3.5">Status</th>
                    <th className="px-4 py-3.5">Usage</th>
                    <th className="px-4 py-3.5">Expires</th>
                    <th className="px-4 py-3.5">Created</th>
                    <th className="px-5 py-3.5 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/80 text-xs">
                  {filteredTokens.map(({ token, computedStatus }) => {
                    const usageRatio =
                      token.maxUses > 0
                        ? Math.min(100, (token.usedCount / token.maxUses) * 100)
                        : 0;
                    const canRevoke =
                      token.isActive && !token.revokedAt && computedStatus !== "REVOKED";

                    return (
                      <tr
                        key={token.id}
                        className="transition hover:bg-slate-900/50"
                      >
                        <td className="px-5 py-3.5">
                          <div className="font-semibold text-white">
                            {token.name}
                          </div>
                          <div className="mt-0.5 font-mono text-[10px] text-slate-500">
                            ID: {token.id}
                          </div>
                        </td>

                        <td className="whitespace-nowrap px-4 py-3.5">
                          <div className="space-y-1">
                            <TokenStatusBadge status={computedStatus} />
                            {token.revokedAt && (
                              <div className="text-[10px] text-rose-400/90">
                                Revoked {formatDateTime(token.revokedAt)}
                              </div>
                            )}
                          </div>
                        </td>

                        <td className="px-4 py-3.5">
                          <div className="w-28 space-y-1.5">
                            <div className="flex items-center justify-between font-mono text-[11px] text-slate-200">
                              <span>
                                {token.usedCount} / {token.maxUses}
                              </span>
                            </div>
                            <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-800">
                              <div
                                className="h-full rounded-full bg-[#2563EB]"
                                style={{ width: `${usageRatio}%` }}
                              />
                            </div>
                          </div>
                        </td>

                        <td
                          className="whitespace-nowrap px-4 py-3.5"
                          title={formatDateTime(token.expiresAt)}
                        >
                          <div className="text-slate-200">
                            {formatExpiryCountdown(token.expiresAt)}
                          </div>
                          <div className="text-[10px] text-slate-500">
                            {formatDateTime(token.expiresAt)}
                          </div>
                        </td>

                        <td className="whitespace-nowrap px-4 py-3.5 text-[11px] text-slate-400">
                          {formatDateTime(token.createdAt)}
                        </td>

                        <td className="whitespace-nowrap px-5 py-3.5 text-right">
                          {canRevoke ? (
                            <button
                              type="button"
                              onClick={() => {
                                setRevokeErrorMessage(null);
                                setTokenToRevoke(token);
                              }}
                              className="inline-flex items-center gap-1.5 rounded-lg border border-rose-500/30 bg-rose-500/10 px-2.5 py-1.5 text-[11px] font-medium text-rose-300 transition hover:bg-rose-500/20 hover:text-rose-200"
                            >
                              <Ban className="h-3.5 w-3.5" />
                              <span>Revoke</span>
                            </button>
                          ) : (
                            <span className="text-[11px] text-slate-600">
                              —
                            </span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>

          {/* Mobile Cards */}
          <div className="space-y-3 md:hidden">
            {filteredTokens.map(({ token, computedStatus }) => {
              const canRevoke =
                token.isActive && !token.revokedAt && computedStatus !== "REVOKED";

              return (
                <div
                  key={token.id}
                  className="rounded-xl border border-slate-800 bg-[#0F172A] p-4 shadow-lg"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <div className="truncate text-sm font-semibold text-white">
                        {token.name}
                      </div>
                      <div className="mt-0.5 truncate font-mono text-[10px] text-slate-500">
                        {token.id}
                      </div>
                    </div>
                    <TokenStatusBadge status={computedStatus} />
                  </div>

                  <div className="mt-3 grid grid-cols-2 gap-2 border-t border-slate-800/80 pt-3 text-[11px] text-slate-300">
                    <div>
                      <span className="text-slate-500">Usage: </span>
                      <span className="font-mono font-medium">
                        {token.usedCount} / {token.maxUses}
                      </span>
                    </div>
                    <div className="flex items-center gap-1 text-slate-300">
                      <Clock className="h-3 w-3 text-slate-500" />
                      <span>{formatExpiryCountdown(token.expiresAt)}</span>
                    </div>
                    <div className="col-span-2 flex items-center gap-1 text-slate-400">
                      <Calendar className="h-3 w-3 text-slate-500" />
                      <span>Created {formatDateTime(token.createdAt)}</span>
                    </div>
                    {token.revokedAt && (
                      <div className="col-span-2 text-rose-400">
                        Revoked {formatDateTime(token.revokedAt)}
                      </div>
                    )}
                  </div>

                  {canRevoke && (
                    <div className="mt-3 border-t border-slate-800/80 pt-3">
                      <button
                        type="button"
                        onClick={() => {
                          setRevokeErrorMessage(null);
                          setTokenToRevoke(token);
                        }}
                        className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg border border-rose-500/30 bg-rose-500/10 px-3 py-1.5 text-xs font-medium text-rose-300 transition hover:bg-rose-500/20"
                      >
                        <Ban className="h-3.5 w-3.5" />
                        <span>Revoke Token</span>
                      </button>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </>
      )}

      {/* =====================================================================
          7. MODALS
      ===================================================================== */}
      {createModalOpen && (
        <CreateTokenModal
          isOpen={createModalOpen}
          isPending={createMutation.isPending}
          errorMessage={createErrorMessage}
          organizationName={activeOrg?.name || "Active Organization"}
          onClose={() => {
            if (!createMutation.isPending) {
              setCreateModalOpen(false);
            }
          }}
          onSubmit={(input) => createMutation.mutate(input)}
        />
      )}

      {revealedToken && (
        <RevealTokenModal
          createdToken={revealedToken}
          onAcknowledgeAndClose={() => setRevealedToken(null)}
        />
      )}

      <RevokeTokenModal
        token={tokenToRevoke}
        isPending={revokeMutation.isPending}
        errorMessage={revokeErrorMessage}
        onClose={() => {
          if (!revokeMutation.isPending) {
            setTokenToRevoke(null);
          }
        }}
        onConfirm={() => {
          if (tokenToRevoke) {
            revokeMutation.mutate(tokenToRevoke.id);
          }
        }}
      />
    </div>
  );
}

export default function EnrollmentPage() {
  const { activeOrg, activeOrgId, loadingOrgs } = useDashboard();

  if (loadingOrgs) {
    return (
      <div className="space-y-6 animate-pulse">
        <div className="h-10 w-64 rounded-lg bg-slate-800" />
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className="h-24 rounded-xl bg-slate-900" />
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
          Select or create an organization in the sidebar to manage enrollment tokens.
        </p>
      </div>
    );
  }

  return (
    <EnrollmentPortalContent
      key={activeOrgId}
      activeOrgId={activeOrgId}
      activeOrg={activeOrg}
    />
  );
}
