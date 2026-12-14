"use client";

import React from "react";
import { AlertTriangle, Ban, Loader2, X } from "lucide-react";
import { EnrollmentToken } from "@/lib/api";
import { formatDateTime } from "@/components/dashboard/devices/device-formatters";

interface RevokeTokenModalProps {
  token: EnrollmentToken | null;
  isPending: boolean;
  errorMessage: string | null;
  onClose: () => void;
  onConfirm: () => void;
}

export function RevokeTokenModal({
  token,
  isPending,
  errorMessage,
  onClose,
  onConfirm,
}: RevokeTokenModalProps) {
  if (!token) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="revoke-enrollment-token-title"
    >
      <div className="w-full max-w-md rounded-2xl border border-slate-800 bg-[#0F172A] p-6 shadow-2xl">
        {/* Header */}
        <div className="flex items-start justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-rose-500/30 bg-rose-500/15 text-rose-400">
              <Ban className="h-5 w-5" />
            </div>
            <div>
              <h2
                id="revoke-enrollment-token-title"
                className="text-sm font-semibold text-white"
              >
                Revoke Enrollment Token
              </h2>
              <p className="text-[11px] text-slate-400">
                Token: <span className="font-medium text-slate-200">{token.name}</span>
              </p>
            </div>
          </div>

          <button
            type="button"
            disabled={isPending}
            onClick={onClose}
            aria-label="Close revocation dialog"
            className="rounded-lg p-1 text-slate-400 transition hover:bg-slate-800 hover:text-white disabled:opacity-50"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Details & Impact */}
        <div className="mt-4 space-y-3 text-xs leading-relaxed text-slate-300">
          <p>
            Revoking this enrollment token immediately prevents any new devices from enrolling with it.
          </p>

          <div className="rounded-xl border border-slate-800 bg-slate-900/60 p-3 text-[11px] text-slate-400">
            <div className="flex justify-between">
              <span>Current usage:</span>
              <span className="font-medium text-slate-200">
                {token.usedCount} / {token.maxUses}
              </span>
            </div>
            <div className="mt-1 flex justify-between">
              <span>Scheduled expiry:</span>
              <span className="font-medium text-slate-200">
                {formatDateTime(token.expiresAt)}
              </span>
            </div>
          </div>

          <div className="flex items-start gap-2 rounded-lg border border-amber-500/30 bg-amber-500/10 p-3 text-[11px] text-amber-200">
            <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-400" />
            <span>
              Endpoints that have already enrolled using this token will retain their own device credentials and remain unaffected.
            </span>
          </div>

          {errorMessage && (
            <div className="rounded-lg border border-rose-500/40 bg-rose-950/40 p-3 text-[11px] text-rose-300">
              {errorMessage}
            </div>
          )}
        </div>

        {/* Actions */}
        <div className="mt-6 flex items-center justify-end gap-2.5">
          <button
            type="button"
            disabled={isPending}
            onClick={onClose}
            className="rounded-lg border border-slate-700 bg-slate-900 px-3.5 py-2 text-xs font-medium text-slate-300 transition hover:bg-slate-800 hover:text-white disabled:opacity-50"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={isPending}
            onClick={onConfirm}
            className="inline-flex items-center gap-2 rounded-lg bg-rose-600 px-4 py-2 text-xs font-semibold text-white shadow-lg shadow-rose-950/50 transition hover:bg-rose-500 disabled:opacity-60"
          >
            {isPending ? (
              <>
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                <span>Revoking...</span>
              </>
            ) : (
              <>
                <Ban className="h-3.5 w-3.5" />
                <span>Confirm Revocation</span>
              </>
            )}
          </button>
        </div>
      </div>
    </div>
  );
}
