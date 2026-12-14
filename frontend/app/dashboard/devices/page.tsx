"use client";

import React, { useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import {
  AlertTriangle,
  Building2,
  Calendar,
  ChevronRight,
  Clock,
  Globe,
  KeyRound,
  Laptop,
  Monitor,
  RefreshCw,
  Search,
  ShieldAlert,
  User as UserIcon,
  WifiOff,
  X,
} from "lucide-react";
import { api, Endpoint, EndpointStatus, OperatingSystem } from "@/lib/api";
import { useDashboard } from "@/lib/context/dashboard-context";

type StatusFilter = "ALL" | "ONLINE" | "OFFLINE" | "ISOLATED";

const STATUS_FILTERS: { value: StatusFilter; label: string }[] = [
  { value: "ALL", label: "All" },
  { value: "ONLINE", label: "Online" },
  { value: "OFFLINE", label: "Offline" },
  { value: "ISOLATED", label: "Isolated" },
];

function formatRelativeTime(dateInput: string | null): string {
  if (!dateInput) return "Never";
  const date = new Date(dateInput);
  if (Number.isNaN(date.getTime())) return "Unknown";

  const diffMs = Date.now() - date.getTime();
  if (diffMs < 0) return "Just now";

  const seconds = Math.floor(diffMs / 1000);
  if (seconds < 60) return "Just now";

  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return `${minutes}m ago`;

  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h ago`;

  const days = Math.floor(hours / 24);
  if (days < 30) return `${days}d ago`;

  return date.toLocaleDateString();
}

function formatDateTime(dateInput: string | null): string {
  if (!dateInput) return "—";
  const date = new Date(dateInput);
  if (Number.isNaN(date.getTime())) return "—";

  return date.toLocaleString(undefined, {
    year: "numeric",
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function formatOsLabel(os: OperatingSystem): string {
  switch (os) {
    case "WINDOWS":
      return "Windows";
    case "LINUX":
      return "Linux";
    case "MACOS":
      return "macOS";
    default:
      return os;
  }
}

function StatusBadge({ status }: { status: EndpointStatus }) {
  switch (status) {
    case "ONLINE":
      return (
        <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-0.5 text-[11px] font-medium text-emerald-400">
          <span className="relative flex h-1.5 w-1.5">
            <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400 opacity-75" />
            <span className="relative inline-flex h-1.5 w-1.5 rounded-full bg-emerald-400" />
          </span>
          Online
        </span>
      );
    case "OFFLINE":
      return (
        <span className="inline-flex items-center gap-1.5 rounded-full border border-slate-700 bg-slate-800/80 px-2.5 py-0.5 text-[11px] font-medium text-slate-300">
          <span className="h-1.5 w-1.5 rounded-full bg-slate-400" />
          Offline
        </span>
      );
    case "ISOLATED":
      return (
        <span className="inline-flex items-center gap-1.5 rounded-full border border-amber-500/30 bg-amber-500/10 px-2.5 py-0.5 text-[11px] font-medium text-amber-400">
          <span className="h-1.5 w-1.5 rounded-full bg-amber-400" />
          Isolated
        </span>
      );
    case "QUARANTINED":
      return (
        <span className="inline-flex items-center gap-1.5 rounded-full border border-rose-500/30 bg-rose-500/10 px-2.5 py-0.5 text-[11px] font-medium text-rose-400">
          <span className="h-1.5 w-1.5 rounded-full bg-rose-400" />
          Quarantined
        </span>
      );
    case "RETIRED":
      return (
        <span className="inline-flex items-center gap-1.5 rounded-full border border-slate-800 bg-slate-900 px-2.5 py-0.5 text-[11px] font-medium text-slate-500">
          <span className="h-1.5 w-1.5 rounded-full bg-slate-600" />
          Retired
        </span>
      );
    default:
      return (
        <span className="inline-flex items-center gap-1.5 rounded-full border border-slate-700 bg-slate-800 px-2.5 py-0.5 text-[11px] font-medium text-slate-300">
          {status}
        </span>
      );
  }
}

export default function EndpointInventoryPage() {
  const router = useRouter();
  const { activeOrg, activeOrgId, loadingOrgs } = useDashboard();

  const [searchQuery, setSearchQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("ALL");

  const {
    data: endpoints = [],
    isLoading,
    isFetching,
    error,
    refetch,
  } = useQuery({
    queryKey: ["endpoints", activeOrgId],
    queryFn: async () => {
      const response = await api.get<Endpoint[]>("/endpoints");
      return response.data;
    },
    enabled: Boolean(activeOrgId),
  });

  const statusCounts = useMemo(() => {
    const counts = {
      ALL: endpoints.length,
      ONLINE: 0,
      OFFLINE: 0,
      ISOLATED: 0,
    };

    for (const ep of endpoints) {
      if (ep.status === "ONLINE") counts.ONLINE += 1;
      else if (ep.status === "OFFLINE") counts.OFFLINE += 1;
      else if (ep.status === "ISOLATED") counts.ISOLATED += 1;
    }

    return counts;
  }, [endpoints]);

  const filteredEndpoints = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();

    return endpoints.filter((ep) => {
      if (statusFilter !== "ALL" && ep.status !== statusFilter) {
        return false;
      }

      if (!query) return true;

      const matchesHostname = ep.hostname.toLowerCase().includes(query);
      const matchesIp = (ep.ipAddress || "").toLowerCase().includes(query);
      const matchesUsername = (ep.username || "").toLowerCase().includes(query);
      const matchesDeviceName = (ep.deviceName || "")
        .toLowerCase()
        .includes(query);

      return matchesHostname || matchesIp || matchesUsername || matchesDeviceName;
    });
  }, [endpoints, searchQuery, statusFilter]);

  const hasActiveFilters = searchQuery.trim().length > 0 || statusFilter !== "ALL";

  function clearFilters() {
    setSearchQuery("");
    setStatusFilter("ALL");
  }

  const showLoading = loadingOrgs || (Boolean(activeOrgId) && isLoading);

  const errorMessage =
    error &&
    typeof error === "object" &&
    "response" in error &&
    (error as { response?: { data?: { message?: string | string[] } } }).response
      ?.data?.message
      ? (() => {
          const msg = (
            error as { response: { data: { message: string | string[] } } }
          ).response.data.message;
          return Array.isArray(msg) ? msg.join(", ") : msg;
        })()
      : "Failed to load endpoint inventory from the backend. Verify active session and permissions.";

  return (
    <div className="space-y-6">
      {/* =====================================================================
          1. PAGE HEADER & ACTIONS
      ===================================================================== */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-white sm:text-2xl">
            Endpoint Inventory
          </h1>
          <p className="text-xs text-slate-400">
            Tenant-scoped directory of enrolled endpoints, connectivity status, and host metadata.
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
            onClick={() => refetch()}
            disabled={!activeOrgId || isFetching}
            className="flex items-center gap-1.5 rounded-lg border border-slate-800 bg-slate-900/80 px-3 py-1.5 text-xs font-medium text-slate-300 transition hover:bg-slate-800 hover:text-white disabled:opacity-50"
            title="Refresh endpoint inventory"
          >
            <RefreshCw
              className={`h-3.5 w-3.5 text-[#60A5FA] ${
                isFetching ? "animate-spin" : ""
              }`}
            />
            <span>{isFetching ? "Refreshing..." : "Refresh"}</span>
          </button>
        </div>
      </div>

      {/* =====================================================================
          2. NO ORGANIZATION ASSIGNED STATE
      ===================================================================== */}
      {!loadingOrgs && !activeOrgId && (
        <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-slate-800 bg-[#0F172A]/60 p-12 text-center">
          <div className="flex h-12 w-12 items-center justify-center rounded-xl border border-slate-800 bg-slate-900 text-slate-400">
            <Building2 className="h-6 w-6" />
          </div>
          <h2 className="mt-4 text-sm font-semibold text-white">
            No Active Organization Selected
          </h2>
          <p className="mt-1 max-w-md text-xs text-slate-400">
            Select or create an organization to view its enrolled Windows endpoints.
          </p>
        </div>
      )}

      {/* =====================================================================
          3. ERROR BANNER
      ===================================================================== */}
      {error && (
        <div className="flex flex-col gap-3 rounded-xl border border-red-900/50 bg-red-950/30 p-4 text-xs text-red-300 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-3">
            <AlertTriangle className="h-4 w-4 shrink-0 text-red-400" />
            <span>{errorMessage}</span>
          </div>
          <button
            type="button"
            onClick={() => refetch()}
            className="self-start rounded bg-red-900/40 px-3 py-1.5 text-xs font-medium text-red-200 transition hover:bg-red-900/60 sm:self-auto"
          >
            Retry
          </button>
        </div>
      )}

      {/* =====================================================================
          4. SEARCH & STATUS FILTER CONTROLS
      ===================================================================== */}
      {activeOrgId && (
        <div className="rounded-xl border border-slate-800 bg-[#0F172A] p-4 shadow-lg">
          <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
            {/* Search Box */}
            <div className="relative flex-1 lg:max-w-md">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search by hostname, IP address, or username..."
                aria-label="Search endpoints by hostname, IP address, or username"
                className="w-full rounded-lg border border-slate-800 bg-[#0B1120] py-2 pl-9 pr-9 text-xs text-slate-100 placeholder:text-slate-500 focus:border-[#2563EB] focus:outline-none focus:ring-1 focus:ring-[#2563EB]"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery("")}
                  aria-label="Clear search query"
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded p-0.5 text-slate-500 hover:bg-slate-800 hover:text-slate-300"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              )}
            </div>

            {/* Status Filter Pills + Clear Action */}
            <div className="flex flex-wrap items-center gap-2">
              <div
                className="flex flex-wrap items-center gap-1.5"
                role="group"
                aria-label="Filter endpoints by status"
              >
                {STATUS_FILTERS.map((filter) => {
                  const isActive = statusFilter === filter.value;
                  const count = statusCounts[filter.value];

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
                  <span>Clear filters</span>
                </button>
              )}
            </div>
          </div>

          {!showLoading && !error && endpoints.length > 0 && (
            <div className="mt-3 flex items-center justify-between border-t border-slate-800/80 pt-3 text-[11px] text-slate-400">
              <span>
                Showing{" "}
                <span className="font-semibold text-slate-200">
                  {filteredEndpoints.length}
                </span>{" "}
                of{" "}
                <span className="font-semibold text-slate-200">
                  {endpoints.length}
                </span>{" "}
                enrolled endpoint{endpoints.length === 1 ? "" : "s"}
              </span>
              <span className="hidden sm:inline text-slate-500">
                Select an endpoint to inspect health telemetry and response controls
              </span>
            </div>
          )}
        </div>
      )}

      {/* =====================================================================
          5. LOADING SKELETON
      ===================================================================== */}
      {showLoading && (
        <div className="overflow-hidden rounded-xl border border-slate-800 bg-[#0F172A]">
          <div className="border-b border-slate-800 bg-slate-900/60 px-5 py-3">
            <div className="h-3 w-48 animate-pulse rounded bg-slate-800" />
          </div>
          <div className="divide-y divide-slate-800/80">
            {[1, 2, 3, 4, 5].map((row) => (
              <div
                key={row}
                className="flex items-center justify-between gap-4 px-5 py-4 animate-pulse"
              >
                <div className="flex items-center gap-3">
                  <div className="h-9 w-9 rounded-lg bg-slate-800" />
                  <div className="space-y-2">
                    <div className="h-3.5 w-36 rounded bg-slate-800" />
                    <div className="h-2.5 w-24 rounded bg-slate-800" />
                  </div>
                </div>
                <div className="hidden h-5 w-20 rounded-full bg-slate-800 sm:block" />
                <div className="hidden h-3 w-28 rounded bg-slate-800 md:block" />
                <div className="hidden h-3 w-24 rounded bg-slate-800 lg:block" />
                <div className="h-7 w-20 rounded-lg bg-slate-800" />
              </div>
            ))}
          </div>
        </div>
      )}

      {/* =====================================================================
          6. EMPTY FLEET STATE (NO ENROLLED DEVICES)
      ===================================================================== */}
      {!showLoading && !error && activeOrgId && endpoints.length === 0 && (
        <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-slate-800 bg-[#0F172A]/60 p-12 text-center">
          <div className="flex h-14 w-14 items-center justify-center rounded-2xl border border-[#2563EB]/30 bg-[#2563EB]/15 text-[#60A5FA]">
            <Laptop className="h-7 w-7" />
          </div>
          <h2 className="mt-4 text-base font-semibold text-white">
            No Endpoints Enrolled Yet
          </h2>
          <p className="mt-1.5 max-w-md text-xs text-slate-400">
            This organization has zero registered Windows endpoints. Generate an enrollment token to provision your first agent.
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
          7. EMPTY SEARCH / FILTER RESULTS STATE
      ===================================================================== */}
      {!showLoading &&
        !error &&
        activeOrgId &&
        endpoints.length > 0 &&
        filteredEndpoints.length === 0 && (
          <div className="flex flex-col items-center justify-center rounded-xl border border-slate-800 bg-[#0F172A] p-10 text-center">
            <div className="flex h-11 w-11 items-center justify-center rounded-xl border border-slate-800 bg-slate-900 text-slate-400">
              {statusFilter === "OFFLINE" ? (
                <WifiOff className="h-5 w-5" />
              ) : statusFilter === "ISOLATED" ? (
                <ShieldAlert className="h-5 w-5" />
              ) : (
                <Search className="h-5 w-5" />
              )}
            </div>
            <h2 className="mt-3 text-sm font-semibold text-white">
              No Matching Endpoints Found
            </h2>
            <p className="mt-1 max-w-md text-xs text-slate-400">
              No enrolled devices match the current search query or status filter.
            </p>
            <button
              type="button"
              onClick={clearFilters}
              className="mt-4 inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-800/80 px-3.5 py-1.5 text-xs font-medium text-slate-200 transition hover:bg-slate-800 hover:text-white"
            >
              <X className="h-3.5 w-3.5" />
              <span>Clear filters</span>
            </button>
          </div>
        )}

      {/* =====================================================================
          8. ENDPOINT INVENTORY TABLE (DESKTOP & TABLET) + CARDS (MOBILE)
      ===================================================================== */}
      {!showLoading && !error && activeOrgId && filteredEndpoints.length > 0 && (
        <>
          {/* Desktop / Tablet Table */}
          <div className="hidden overflow-hidden rounded-xl border border-slate-800 bg-[#0F172A] shadow-xl md:block">
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-left">
                <thead>
                  <tr className="border-b border-slate-800 bg-slate-900/70 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                    <th className="px-5 py-3.5">Endpoint</th>
                    <th className="px-4 py-3.5">Status</th>
                    <th className="px-4 py-3.5">IP &amp; User</th>
                    <th className="px-4 py-3.5">Platform &amp; Agent</th>
                    <th className="px-4 py-3.5">Last Seen</th>
                    <th className="px-4 py-3.5">Registered</th>
                    <th className="px-5 py-3.5 text-right">Details</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/80 text-xs">
                  {filteredEndpoints.map((endpoint) => (
                    <tr
                      key={endpoint.id}
                      onClick={() =>
                        router.push(`/dashboard/devices/${endpoint.id}`)
                      }
                      className="group cursor-pointer transition hover:bg-slate-900/70"
                    >
                      {/* Hostname & Device Name */}
                      <td className="px-5 py-3.5">
                        <div className="flex items-center gap-3">
                          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-slate-800 bg-slate-900 text-[#60A5FA] group-hover:border-[#2563EB]/40 group-hover:bg-[#2563EB]/10">
                            <Monitor className="h-4 w-4" />
                          </div>
                          <div className="min-w-0">
                            <div className="truncate font-semibold text-white group-hover:text-[#60A5FA]">
                              {endpoint.hostname}
                            </div>
                            {endpoint.deviceName &&
                              endpoint.deviceName !== endpoint.hostname && (
                                <div className="truncate text-[11px] text-slate-400">
                                  {endpoint.deviceName}
                                </div>
                              )}
                          </div>
                        </div>
                      </td>

                      {/* Status */}
                      <td className="whitespace-nowrap px-4 py-3.5">
                        <StatusBadge status={endpoint.status} />
                      </td>

                      {/* IP & Username */}
                      <td className="px-4 py-3.5">
                        <div className="space-y-0.5">
                          <div className="font-mono text-[11px] text-slate-200">
                            {endpoint.ipAddress || "—"}
                          </div>
                          <div className="flex items-center gap-1 text-[11px] text-slate-400">
                            <UserIcon className="h-3 w-3 shrink-0 text-slate-500" />
                            <span className="truncate">
                              {endpoint.username || "—"}
                            </span>
                          </div>
                        </div>
                      </td>

                      {/* OS & Agent */}
                      <td className="px-4 py-3.5">
                        <div className="space-y-0.5">
                          <div className="text-slate-200">
                            {endpoint.osVersion ||
                              formatOsLabel(endpoint.operatingSystem)}
                          </div>
                          <div className="text-[11px] text-slate-400">
                            {formatOsLabel(endpoint.operatingSystem)}
                            {endpoint.agentVersion
                              ? ` • Agent v${endpoint.agentVersion}`
                              : ""}
                          </div>
                        </div>
                      </td>

                      {/* Last Seen */}
                      <td
                        className="whitespace-nowrap px-4 py-3.5 text-slate-300"
                        title={formatDateTime(endpoint.lastSeenAt)}
                      >
                        <div className="flex items-center gap-1.5">
                          <Clock className="h-3.5 w-3.5 text-slate-500" />
                          <span>{formatRelativeTime(endpoint.lastSeenAt)}</span>
                        </div>
                      </td>

                      {/* Registered At */}
                      <td className="whitespace-nowrap px-4 py-3.5 text-[11px] text-slate-400">
                        {formatDateTime(endpoint.registeredAt)}
                      </td>

                      {/* View Details Action */}
                      <td className="whitespace-nowrap px-5 py-3.5 text-right">
                        <Link
                          href={`/dashboard/devices/${endpoint.id}`}
                          onClick={(e) => e.stopPropagation()}
                          className="inline-flex items-center gap-1 rounded-lg border border-slate-800 bg-slate-900 px-2.5 py-1.5 text-[11px] font-medium text-slate-300 transition hover:border-[#2563EB]/50 hover:bg-[#2563EB]/15 hover:text-[#60A5FA]"
                        >
                          <span>View</span>
                          <ChevronRight className="h-3.5 w-3.5" />
                        </Link>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {/* Mobile Card List */}
          <div className="space-y-3 md:hidden">
            {filteredEndpoints.map((endpoint) => (
              <div
                key={endpoint.id}
                onClick={() => router.push(`/dashboard/devices/${endpoint.id}`)}
                className="cursor-pointer rounded-xl border border-slate-800 bg-[#0F172A] p-4 shadow-lg transition hover:border-[#2563EB]/50"
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="flex min-w-0 items-center gap-3">
                    <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-slate-800 bg-slate-900 text-[#60A5FA]">
                      <Monitor className="h-4 w-4" />
                    </div>
                    <div className="min-w-0">
                      <div className="truncate text-sm font-semibold text-white">
                        {endpoint.hostname}
                      </div>
                      {endpoint.deviceName &&
                        endpoint.deviceName !== endpoint.hostname && (
                          <div className="truncate text-[11px] text-slate-400">
                            {endpoint.deviceName}
                          </div>
                        )}
                    </div>
                  </div>
                  <StatusBadge status={endpoint.status} />
                </div>

                <div className="mt-4 grid grid-cols-2 gap-2.5 border-t border-slate-800/80 pt-3 text-[11px]">
                  <div className="flex items-center gap-1.5 text-slate-300">
                    <Globe className="h-3.5 w-3.5 shrink-0 text-slate-500" />
                    <span className="truncate font-mono">
                      {endpoint.ipAddress || "—"}
                    </span>
                  </div>
                  <div className="flex items-center gap-1.5 text-slate-300">
                    <UserIcon className="h-3.5 w-3.5 shrink-0 text-slate-500" />
                    <span className="truncate">{endpoint.username || "—"}</span>
                  </div>
                  <div className="flex items-center gap-1.5 text-slate-400">
                    <Laptop className="h-3.5 w-3.5 shrink-0 text-slate-500" />
                    <span className="truncate">
                      {endpoint.osVersion ||
                        formatOsLabel(endpoint.operatingSystem)}
                    </span>
                  </div>
                  <div className="flex items-center gap-1.5 text-slate-400">
                    <Clock className="h-3.5 w-3.5 shrink-0 text-slate-500" />
                    <span className="truncate">
                      Seen {formatRelativeTime(endpoint.lastSeenAt)}
                    </span>
                  </div>
                </div>

                <div className="mt-3 flex items-center justify-between border-t border-slate-800/80 pt-3 text-[11px]">
                  <div className="flex items-center gap-1.5 text-slate-500">
                    <Calendar className="h-3 w-3" />
                    <span>
                      {endpoint.agentVersion
                        ? `Agent v${endpoint.agentVersion}`
                        : formatOsLabel(endpoint.operatingSystem)}
                    </span>
                  </div>
                  <Link
                    href={`/dashboard/devices/${endpoint.id}`}
                    onClick={(e) => e.stopPropagation()}
                    className="inline-flex items-center gap-1 font-medium text-[#60A5FA]"
                  >
                    <span>View Details</span>
                    <ChevronRight className="h-3.5 w-3.5" />
                  </Link>
                </div>
              </div>
            ))}
          </div>
        </>
      )}
    </div>
  );
}
