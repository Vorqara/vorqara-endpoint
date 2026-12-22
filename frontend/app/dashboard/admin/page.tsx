"use client";

import React, { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { AlertTriangle, Building2, Loader2, MailPlus, ScrollText, Users } from "lucide-react";
import { api, User } from "@/lib/api";
import { useDashboard } from "@/lib/context/dashboard-context";
import { extractApiErrorMessage, formatDateTime } from "@/components/dashboard/devices/device-formatters";

interface Invitation {
  id: string;
  email: string;
  role: string;
  status: "PENDING" | "ACCEPTED" | "EXPIRED" | "REVOKED";
  expiresAt: string;
  createdAt: string;
}

interface AuditEvent {
  id: string;
  actorType: string | null;
  eventType: string;
  targetType: string;
  targetId: string | null;
  outcome: "SUCCESS" | "FAILURE";
  details: Record<string, unknown> | null;
  createdAt: string;
}

export default function AdministrationPage() {
  const { user, activeOrg, activeOrgId } = useDashboard();
  const queryClient = useQueryClient();
  const [email, setEmail] = useState("");
  const [role, setRole] = useState("MEMBER");
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const isSuperAdmin = user?.role === "SUPER_ADMIN";

  const usersQuery = useQuery({
    queryKey: ["admin-users"],
    queryFn: async () => {
      const response = await api.get<User[]>("/users");
      return response.data;
    },
    enabled: isSuperAdmin,
  });

  const invitationsQuery = useQuery({
    queryKey: ["invitations", activeOrgId],
    queryFn: async () => {
      const response = await api.get<Invitation[]>(
        `/organizations/${activeOrgId}/invitations`,
      );
      return response.data;
    },
    enabled: Boolean(activeOrgId),
  });

  const auditQuery = useQuery({
    queryKey: ["security-audit", activeOrgId],
    queryFn: async () => {
      const response = await api.get<AuditEvent[]>(
        `/security-audit?limit=100`,
      );
      return response.data;
    },
    enabled: Boolean(activeOrgId),
  });

  async function inviteUser(event: React.FormEvent) {
    event.preventDefault();
    if (!activeOrgId) return;
    setSubmitting(true);
    setFormError(null);
    try {
      await api.post(`/organizations/${activeOrgId}/invitations`, {
        email,
        role,
      });
      setEmail("");
      await queryClient.invalidateQueries({
        queryKey: ["invitations", activeOrgId],
      });
    } catch (error) {
      setFormError(extractApiErrorMessage(error, "Failed to issue invitation."));
    } finally {
      setSubmitting(false);
    }
  }

  async function revokeInvitation(invitationId: string) {
    if (!activeOrgId) return;
    await api.post(
      `/organizations/${activeOrgId}/invitations/${invitationId}/revoke`,
    );
    await queryClient.invalidateQueries({
      queryKey: ["invitations", activeOrgId],
    });
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-bold text-white">Administration</h1>
        <p className="mt-1 text-xs text-slate-400">
          Organization membership, invitations, and security audit history.
        </p>
      </div>

      {!activeOrg && (
        <div className="rounded-xl border border-slate-800 bg-[#0F172A] p-6 text-sm text-slate-300">
          Select an organization to manage its administration workflows.
        </div>
      )}

      {activeOrg && (
        <div className="grid gap-6 xl:grid-cols-2">
          <section className="rounded-xl border border-slate-800 bg-[#0F172A] p-5">
            <div className="flex items-center gap-2 border-b border-slate-800 pb-3">
              <Building2 className="h-4 w-4 text-[#60A5FA]" />
              <h2 className="text-sm font-semibold text-white">Organization</h2>
            </div>
            <dl className="mt-4 grid grid-cols-2 gap-3 text-xs">
              <div><dt className="text-slate-500">Name</dt><dd className="mt-1 text-slate-200">{activeOrg.name}</dd></div>
              <div><dt className="text-slate-500">Status</dt><dd className="mt-1 text-slate-200">{activeOrg.status}</dd></div>
              <div><dt className="text-slate-500">Plan</dt><dd className="mt-1 text-slate-200">{activeOrg.subscriptionPlan}</dd></div>
              <div><dt className="text-slate-500">Timezone</dt><dd className="mt-1 text-slate-200">{activeOrg.timezone}</dd></div>
            </dl>
          </section>

          <section className="rounded-xl border border-slate-800 bg-[#0F172A] p-5">
            <div className="flex items-center gap-2 border-b border-slate-800 pb-3">
              <MailPlus className="h-4 w-4 text-[#60A5FA]" />
              <h2 className="text-sm font-semibold text-white">Invite User</h2>
            </div>
            <form onSubmit={inviteUser} className="mt-4 flex flex-col gap-3 sm:flex-row">
              <input
                type="email"
                required
                value={email}
                onChange={(event) => setEmail(event.target.value)}
                placeholder="user@company.com"
                className="min-w-0 flex-1 rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white outline-none focus:border-[#2563EB]"
              />
              <input
                value={role}
                onChange={(event) => setRole(event.target.value)}
                placeholder="Role"
                className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white outline-none focus:border-[#2563EB] sm:w-32"
              />
              <button
                type="submit"
                disabled={submitting}
                className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-[#2563EB] px-3 py-2 text-xs font-semibold text-white disabled:opacity-50"
              >
                {submitting ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <MailPlus className="h-3.5 w-3.5" />}
                Invite
              </button>
            </form>
            {formError && (
              <div className="mt-3 flex items-center gap-2 text-xs text-rose-300">
                <AlertTriangle className="h-3.5 w-3.5" /> {formError}
              </div>
            )}
          </section>

          {isSuperAdmin && (
            <section className="rounded-xl border border-slate-800 bg-[#0F172A] p-5 xl:col-span-2">
              <div className="flex items-center gap-2 border-b border-slate-800 pb-3">
                <Users className="h-4 w-4 text-[#60A5FA]" />
                <h2 className="text-sm font-semibold text-white">Platform Users</h2>
              </div>
              {usersQuery.isLoading ? (
                <div className="py-5 text-xs text-slate-400">Loading users...</div>
              ) : usersQuery.error ? (
                <div className="py-5 text-xs text-rose-300">Permission denied or unable to load users.</div>
              ) : (
                <div className="mt-3 divide-y divide-slate-800">
                  {(usersQuery.data || []).map((account) => (
                    <div key={account.id} className="flex items-center justify-between py-2.5 text-xs">
                      <span className="text-slate-200">{account.firstName} {account.lastName}</span>
                      <span className="text-slate-400">{account.email}</span>
                      <span className="rounded bg-slate-800 px-2 py-1 text-slate-300">{account.role}</span>
                    </div>
                  ))}
                </div>
              )}
            </section>
          )}

          <section className="rounded-xl border border-slate-800 bg-[#0F172A] p-5">
            <h2 className="border-b border-slate-800 pb-3 text-sm font-semibold text-white">Invitations</h2>
            {invitationsQuery.isLoading ? (
              <div className="py-4 text-xs text-slate-400">Loading invitations...</div>
            ) : invitationsQuery.error ? (
              <div className="py-4 text-xs text-rose-300">Unable to load invitations.</div>
            ) : (
              <div className="mt-3 space-y-2">
                {(invitationsQuery.data || []).map((invitation) => (
                  <div key={invitation.id} className="flex items-center justify-between rounded-lg border border-slate-800 p-3 text-xs">
                    <div>
                      <div className="text-slate-200">{invitation.email}</div>
                      <div className="mt-1 text-slate-500">{invitation.role} · {invitation.status} · expires {formatDateTime(invitation.expiresAt)}</div>
                    </div>
                    {invitation.status === "PENDING" && (
                      <button type="button" onClick={() => void revokeInvitation(invitation.id)} className="text-xs text-rose-300 hover:text-rose-200">
                        Revoke
                      </button>
                    )}
                  </div>
                ))}
                {(invitationsQuery.data || []).length === 0 && <div className="py-4 text-xs text-slate-500">No invitations.</div>}
              </div>
            )}
          </section>

          <section className="rounded-xl border border-slate-800 bg-[#0F172A] p-5">
            <div className="flex items-center gap-2 border-b border-slate-800 pb-3">
              <ScrollText className="h-4 w-4 text-[#60A5FA]" />
              <h2 className="text-sm font-semibold text-white">Security Audit</h2>
            </div>
            {auditQuery.isLoading ? (
              <div className="py-4 text-xs text-slate-400">Loading audit history...</div>
            ) : auditQuery.error ? (
              <div className="py-4 text-xs text-rose-300">Unable to load audit history.</div>
            ) : (
              <div className="mt-3 max-h-80 space-y-2 overflow-y-auto">
                {(auditQuery.data || []).map((event) => (
                  <div key={event.id} className="rounded-lg border border-slate-800 p-3 text-xs">
                    <div className="flex justify-between gap-3">
                      <span className="font-medium text-slate-200">{event.eventType}</span>
                      <span className={event.outcome === "SUCCESS" ? "text-emerald-400" : "text-rose-400"}>{event.outcome}</span>
                    </div>
                    <div className="mt-1 text-slate-500">{event.targetType}{event.targetId ? ` · ${event.targetId}` : ""} · {formatDateTime(event.createdAt)}</div>
                  </div>
                ))}
                {(auditQuery.data || []).length === 0 && <div className="py-4 text-xs text-slate-500">No audit events.</div>}
              </div>
            )}
          </section>
        </div>
      )}
    </div>
  );
}
