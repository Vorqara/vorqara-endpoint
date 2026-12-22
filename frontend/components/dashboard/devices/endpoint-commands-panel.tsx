"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  Info,
  Loader2,
  Play,
  RefreshCw,
  Search,
  ShieldAlert,
  Terminal,
  XCircle,
} from "lucide-react";
import { api, CommandStatus, Endpoint, EndpointCommand } from "@/lib/api";
import { extractApiErrorMessage, formatDateTime } from "./device-formatters";

interface EndpointCommandsPanelProps {
  endpoint: Endpoint;
}

type DiagnosticCommand =
  | "GET_SYSTEM_INFO"
  | "process.list"
  | "process.terminate"
  | "powershell.run";

function CommandStatusBadge({ status }: { status: CommandStatus }) {
  switch (status) {
    case "PENDING":
      return (
        <span className="inline-flex items-center gap-1 rounded-full border border-slate-700 bg-slate-800 px-2 py-0.5 text-[10px] font-medium text-slate-300">
          <Clock className="h-3 w-3 text-slate-400" />
          PENDING
        </span>
      );
    case "RUNNING":
      return (
        <span className="inline-flex items-center gap-1 rounded-full border border-[#2563EB]/40 bg-[#2563EB]/15 px-2 py-0.5 text-[10px] font-medium text-[#60A5FA]">
          <Loader2 className="h-3 w-3 animate-spin" />
          RUNNING
        </span>
      );
    case "COMPLETED":
      return (
        <span className="inline-flex items-center gap-1 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2 py-0.5 text-[10px] font-medium text-emerald-400">
          <CheckCircle2 className="h-3 w-3" />
          COMPLETED
        </span>
      );
    case "FAILED":
      return (
        <span className="inline-flex items-center gap-1 rounded-full border border-rose-500/30 bg-rose-500/10 px-2 py-0.5 text-[10px] font-medium text-rose-400">
          <XCircle className="h-3 w-3" />
          FAILED
        </span>
      );
    case "UNSUPPORTED":
      return (
        <span className="inline-flex items-center gap-1 rounded-full border border-amber-500/30 bg-amber-500/10 px-2 py-0.5 text-[10px] font-medium text-amber-300">
          <Info className="h-3 w-3" />
          UNSUPPORTED
        </span>
      );
    default:
      return (
        <span className="inline-flex items-center rounded-full border border-slate-700 bg-slate-800 px-2 py-0.5 text-[10px] font-medium text-slate-300">
          {status}
        </span>
      );
  }
}

export function EndpointCommandsPanel({ endpoint }: EndpointCommandsPanelProps) {
  const [commands, setCommands] = useState<EndpointCommand[]>([]);
  const [dispatchingCommand, setDispatchingCommand] =
    useState<DiagnosticCommand | null>(null);
  const [processPid, setProcessPid] = useState("");
  const [dispatchError, setDispatchError] = useState<string | null>(null);

  const [lookupId, setLookupId] = useState("");
  const [lookupPending, setLookupPending] = useState(false);
  const [lookupError, setLookupError] = useState<string | null>(null);

  const [expandedIds, setExpandedIds] = useState<Record<string, boolean>>({});
  const [refreshingId, setRefreshingId] = useState<string | null>(null);

  const isRevokedOrRetired =
    endpoint.status === "RETIRED" || Boolean(endpoint.credentialRevokedAt);

  const refreshSingleCommand = useCallback(async (commandId: string) => {
    setRefreshingId(commandId);
    try {
      const response = await api.get<EndpointCommand>(
        `/endpoint-commands/command/${commandId}`,
      );
      const updated = response.data;
      setCommands((prev) => {
        const exists = prev.some((c) => c.id === updated.id);
        if (!exists) return [updated, ...prev];
        return prev.map((c) => (c.id === updated.id ? updated : c));
      });
    } catch {
      // Keep existing state if transient poll fails
    } finally {
      setRefreshingId(null);
    }
  }, []);

  // Poll PENDING / RUNNING commands every 3 seconds until terminal state
  const activeCommandIds = useMemo(
    () =>
      commands
        .filter(
          (c) =>
            !isRevokedOrRetired &&
            (c.status === "PENDING" || c.status === "RUNNING"),
        )
        .map((c) => c.id),
    [commands, isRevokedOrRetired],
  );
  const activeIdsKey = activeCommandIds.join(",");

  useEffect(() => {
    if (!activeIdsKey) return;

    const idsToPoll = activeIdsKey.split(",");
    const timer = setInterval(() => {
      for (const id of idsToPoll) {
        void refreshSingleCommand(id);
      }
    }, 3000);

    return () => clearInterval(timer);
  }, [activeIdsKey, refreshSingleCommand]);

  async function handleQueueCommand(
    commandName: DiagnosticCommand,
    payload?: Record<string, unknown>,
  ) {
    setDispatchError(null);
    setDispatchingCommand(commandName);

    try {
      const operationId = crypto.randomUUID();
      const response = await api.post<EndpointCommand>(
        `/endpoint-commands/${endpoint.id}`,
        { command: commandName, payload, operationId },
      );
      const created = response.data;
      setCommands((prev) => [created, ...prev.filter((c) => c.id !== created.id)]);
      setExpandedIds((prev) => ({ ...prev, [created.id]: true }));
    } catch (err: unknown) {
      setDispatchError(
        extractApiErrorMessage(err, `Failed to queue ${commandName}.`),
      );
    } finally {
      setDispatchingCommand(null);
    }
  }

  async function handleLookupCommand(e: React.FormEvent) {
    e.preventDefault();
    const trimmed = lookupId.trim();
    if (!trimmed) return;

    setLookupError(null);
    setLookupPending(true);

    try {
      const response = await api.get<EndpointCommand>(
        `/endpoint-commands/command/${trimmed}`,
      );
      const fetched = response.data;

      if (fetched.endpointId !== endpoint.id) {
        setLookupError(
          "Command ID belongs to a different endpoint and cannot be attached to this view.",
        );
        return;
      }

      setCommands((prev) => [fetched, ...prev.filter((c) => c.id !== fetched.id)]);
      setExpandedIds((prev) => ({ ...prev, [fetched.id]: true }));
      setLookupId("");
    } catch (err: unknown) {
      setLookupError(
        extractApiErrorMessage(err, "Command not found for this organization."),
      );
    } finally {
      setLookupPending(false);
    }
  }

  function toggleExpanded(id: string) {
    setExpandedIds((prev) => ({ ...prev, [id]: !prev[id] }));
  }

  return (
    <div className="space-y-6">
      {/* ===================================================================
          DIAGNOSTIC COMMAND DISPATCH & SESSION HISTORY
      =================================================================== */}
      <section className="rounded-xl border border-slate-800 bg-[#0F172A] p-6 shadow-xl">
        <div className="flex flex-col gap-3 border-b border-slate-800/80 pb-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <div className="flex items-center gap-2">
              <Terminal className="h-4 w-4 text-[#60A5FA]" />
              <h2 className="text-sm font-semibold text-white">
                Diagnostic Command Execution
              </h2>
            </div>
            <p className="mt-0.5 text-xs text-slate-400">
              Queue verified read-only diagnostic commands and track agent execution status.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={isRevokedOrRetired || dispatchingCommand !== null}
              onClick={() => handleQueueCommand("GET_SYSTEM_INFO")}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#2563EB]/40 bg-[#2563EB]/15 px-3 py-1.5 text-xs font-medium text-[#60A5FA] transition hover:bg-[#2563EB]/25 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {dispatchingCommand === "GET_SYSTEM_INFO" ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Play className="h-3.5 w-3.5" />
              )}
              <span>Collect System Info</span>
            </button>

            <button
              type="button"
              disabled={isRevokedOrRetired || dispatchingCommand !== null}
              onClick={() => handleQueueCommand("process.list")}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs font-medium text-slate-200 transition hover:bg-slate-800 hover:text-white disabled:cursor-not-allowed disabled:opacity-50"
            >
              {dispatchingCommand === "process.list" ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Play className="h-3.5 w-3.5" />
              )}
              <span>List Processes</span>
            </button>

            <button
              type="button"
              disabled={isRevokedOrRetired || dispatchingCommand !== null}
              onClick={() =>
                handleQueueCommand("powershell.run", {
                  operation: "GET_MP_COMPUTER_STATUS",
                })
              }
              className="inline-flex items-center gap-1.5 rounded-lg border border-violet-500/40 bg-violet-500/10 px-3 py-1.5 text-xs font-medium text-violet-300 transition hover:bg-violet-500/20 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {dispatchingCommand === "powershell.run" ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Play className="h-3.5 w-3.5" />
              )}
              <span>Get Defender Status</span>
            </button>

            <div className="flex items-center gap-1.5">
              <input
                type="number"
                min={1}
                value={processPid}
                onChange={(event) => setProcessPid(event.target.value)}
                placeholder="PID"
                aria-label="Process ID to terminate"
                className="h-8 w-20 rounded-lg border border-slate-700 bg-slate-950 px-2 text-xs text-white placeholder:text-slate-500 outline-none focus:border-rose-500"
              />
              <button
                type="button"
                disabled={
                  isRevokedOrRetired ||
                  dispatchingCommand !== null ||
                  !/^[1-9]\d*$/.test(processPid)
                }
                  onClick={() => {
                    if (
                      !window.confirm(
                        `Terminate process PID ${processPid} on ${endpoint.hostname}?`,
                      )
                    ) return;
                  handleQueueCommand("process.terminate", {
                    pid: Number(processPid),
                    });
                  }}
                className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-rose-500/40 bg-rose-500/10 px-3 text-xs font-medium text-rose-300 transition hover:bg-rose-500/20 disabled:cursor-not-allowed disabled:opacity-50"
              >
                <XCircle className="h-3.5 w-3.5" />
                <span>Terminate</span>
              </button>
            </div>
          </div>
        </div>

        {/* Status Warnings */}
        {isRevokedOrRetired && (
          <div className="mt-4 flex items-start gap-2.5 rounded-lg border border-slate-800 bg-slate-900/70 p-3 text-xs text-slate-300">
            <Info className="mt-0.5 h-4 w-4 shrink-0 text-slate-400" />
            <span>
              Command dispatch is disabled because this endpoint is{" "}
              <strong className="text-white">RETIRED</strong> or its credentials have been revoked.
              Pending commands will not be delivered. A running command without a final accepted
              result has an unverified outcome.
            </span>
          </div>
        )}

        {!isRevokedOrRetired && endpoint.connectivityStatus === "OFFLINE" && (
          <div className="mt-4 flex items-start gap-2.5 rounded-lg border border-amber-500/30 bg-amber-500/10 p-3 text-xs text-amber-200">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-400" />
            <span>
              Endpoint is currently <strong>OFFLINE</strong>. Dispatched commands will remain{" "}
              <span className="font-mono">PENDING</span> until the agent resumes polling.
            </span>
          </div>
        )}

        {dispatchError && (
          <div className="mt-4 flex items-center gap-2 rounded-lg border border-rose-500/40 bg-rose-950/30 p-3 text-xs text-rose-300">
            <AlertTriangle className="h-4 w-4 shrink-0 text-rose-400" />
            <span>{dispatchError}</span>
          </div>
        )}

        {/* Command Lookup by ID + Backend Scope Note */}
        <div className="mt-4 flex flex-col gap-3 rounded-lg border border-slate-800/80 bg-slate-900/40 p-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-start gap-2 text-[11px] text-slate-400">
            <Info className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#60A5FA]" />
            <span>
              Session command tracker polls active commands via{" "}
              <code className="text-slate-300">GET /api/endpoint-commands/command/:commandId</code>.
              A persistent per-endpoint command list API is not yet exposed by the backend.
            </span>
          </div>

          <form
            onSubmit={handleLookupCommand}
            className="flex shrink-0 items-center gap-1.5"
          >
            <div className="relative">
              <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3 w-3 -translate-y-1/2 text-slate-500" />
              <input
                type="text"
                value={lookupId}
                onChange={(e) => setLookupId(e.target.value)}
                placeholder="Lookup command ID..."
                aria-label="Lookup command by ID"
                className="w-44 rounded-lg border border-slate-800 bg-[#0B1120] py-1.5 pl-7 pr-2 text-[11px] text-slate-200 placeholder:text-slate-500 focus:border-[#2563EB] focus:outline-none"
              />
            </div>
            <button
              type="submit"
              disabled={lookupPending || !lookupId.trim()}
              className="rounded-lg border border-slate-700 bg-slate-800 px-2.5 py-1.5 text-[11px] font-medium text-slate-200 transition hover:bg-slate-700 disabled:opacity-50"
            >
              {lookupPending ? "Checking..." : "Track"}
            </button>
          </form>
        </div>

        {lookupError && (
          <div className="mt-2 text-[11px] text-rose-400">{lookupError}</div>
        )}

        {/* Tracked Command History List */}
        {commands.length === 0 ? (
          <div className="mt-5 rounded-xl border border-dashed border-slate-800 bg-slate-900/30 p-7 text-center text-xs text-slate-400">
            No diagnostic commands dispatched or tracked in this session yet.
          </div>
        ) : (
          <div className="mt-5 space-y-3">
            {commands.map((cmd) => {
              const isExpanded = Boolean(expandedIds[cmd.id]);
              const isProcessArray =
                cmd.command === "process.list" && Array.isArray(cmd.output);

              return (
                <div
                  key={cmd.id}
                  className="overflow-hidden rounded-xl border border-slate-800 bg-slate-900/50"
                >
                  <div className="flex flex-col gap-2 p-3.5 sm:flex-row sm:items-center sm:justify-between">
                    <div className="min-w-0 space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono text-xs font-semibold text-white">
                          {cmd.command}
                        </span>
                        <CommandStatusBadge status={cmd.status} />
                        {typeof cmd.exitCode === "number" && (
                          <span className="rounded bg-slate-800 px-1.5 py-0.5 font-mono text-[10px] text-slate-300">
                            exit: {cmd.exitCode}
                          </span>
                        )}
                        {isProcessArray && (
                          <span className="rounded bg-[#2563EB]/15 px-1.5 py-0.5 text-[10px] text-[#60A5FA]">
                            {(cmd.output as unknown[]).length} processes
                          </span>
                        )}
                      </div>
                      <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[11px] text-slate-400">
                        <span className="font-mono text-[10px] text-slate-500">
                          ID: {cmd.id}
                        </span>
                        <span>Queued: {formatDateTime(cmd.createdAt)}</span>
                        {cmd.executedAt && (
                          <span>Result reported: {formatDateTime(cmd.executedAt)}</span>
                        )}
                      </div>
                      {isRevokedOrRetired &&
                        (cmd.status === "PENDING" || cmd.status === "RUNNING") && (
                          <p className="text-[11px] text-amber-300">
                            {cmd.status === "PENDING"
                              ? "This pending command will not be delivered to the retired endpoint."
                              : "No final result was accepted before retirement; execution outcome is unverified."}
                          </p>
                        )}
                    </div>

                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => refreshSingleCommand(cmd.id)}
                        disabled={refreshingId === cmd.id}
                        title="Refresh command status"
                        className="rounded-lg border border-slate-800 bg-slate-900 p-1.5 text-slate-400 transition hover:bg-slate-800 hover:text-white disabled:opacity-50"
                      >
                        <RefreshCw
                          className={`h-3.5 w-3.5 ${
                            refreshingId === cmd.id ? "animate-spin" : ""
                          }`}
                        />
                      </button>

                      <button
                        type="button"
                        onClick={() => toggleExpanded(cmd.id)}
                        className="inline-flex items-center gap-1 rounded-lg border border-slate-800 bg-slate-900 px-2.5 py-1.5 text-[11px] font-medium text-slate-300 transition hover:bg-slate-800 hover:text-white"
                      >
                        <span>{isExpanded ? "Hide Output" : "View Output"}</span>
                        {isExpanded ? (
                          <ChevronUp className="h-3.5 w-3.5" />
                        ) : (
                          <ChevronDown className="h-3.5 w-3.5" />
                        )}
                      </button>
                    </div>
                  </div>

                  {isExpanded && (
                    <div className="border-t border-slate-800 bg-[#0B1120] p-3.5">
                      {cmd.error && (
                        <div className="mb-3 rounded-lg border border-rose-500/30 bg-rose-950/30 p-2.5 font-mono text-[11px] text-rose-300">
                          Error: {cmd.error}
                        </div>
                      )}

                      {cmd.output !== null && cmd.output !== undefined ? (
                        <pre className="max-h-72 overflow-auto rounded-lg border border-slate-800/80 bg-[#0F172A] p-3 font-mono text-[11px] leading-relaxed text-slate-200">
                          {JSON.stringify(cmd.output, null, 2)}
                        </pre>
                      ) : (
                        <div className="text-[11px] text-slate-500">
                          {cmd.status === "PENDING" || cmd.status === "RUNNING"
                            ? "Waiting for agent execution result..."
                            : "No output payload returned."}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* ===================================================================
          DEFERRED OPERATIONAL RESPONSE ACTIONS NOTICE
      =================================================================== */}
      <section className="rounded-xl border border-slate-800 bg-[#0F172A] p-5">
        <div className="flex items-start gap-3">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-amber-500/30 bg-amber-500/10 text-amber-400">
            <ShieldAlert className="h-4 w-4" />
          </div>
          <div className="space-y-1.5">
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="text-xs font-semibold text-white">
                Operational Security Response Actions Deferred
              </h3>
              <span className="rounded-full border border-slate-700 bg-slate-800 px-2 py-0.5 text-[10px] font-medium text-slate-300">
                Agent Enforcement Pending
              </span>
            </div>
            <p className="text-[11px] leading-relaxed text-slate-400">
              Host containment and remediation commands (
              <code className="text-slate-300">endpoint:scan</code>,{" "}
              <code className="text-slate-300">endpoint:isolate</code>,{" "}
              <code className="text-slate-300">endpoint:restore</code>) are disabled. Existing queued commands are reported as unsupported and are not marked completed.
            </p>
          </div>
        </div>
      </section>
    </div>
  );
}
