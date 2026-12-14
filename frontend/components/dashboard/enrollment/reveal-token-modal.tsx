"use client";

import React, { useState } from "react";
import {
  AlertTriangle,
  Check,
  Copy,
  KeyRound,
  ShieldCheck,
} from "lucide-react";
import { CreatedEnrollmentToken } from "@/lib/api";
import { formatDateTime } from "@/components/dashboard/devices/device-formatters";

interface RevealTokenModalProps {
  createdToken: CreatedEnrollmentToken | null;
  onAcknowledgeAndClose: () => void;
}

export function RevealTokenModal({
  createdToken,
  onAcknowledgeAndClose,
}: RevealTokenModalProps) {
  const [copied, setCopied] = useState(false);
  const [copyError, setCopyError] = useState(false);

  if (!createdToken) return null;

  async function handleCopyToken() {
    if (!createdToken) return;
    setCopyError(false);

    try {
      await navigator.clipboard.writeText(createdToken.rawToken);
      setCopied(true);
    } catch {
      setCopyError(true);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="reveal-enrollment-token-title"
    >
      <div className="w-full max-w-lg rounded-2xl border border-slate-800 bg-[#0F172A] p-6 shadow-2xl">
        {/* Header */}
        <div className="flex items-start gap-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-emerald-500/30 bg-emerald-500/15 text-emerald-400">
            <ShieldCheck className="h-5 w-5" />
          </div>
          <div>
            <h2
              id="reveal-enrollment-token-title"
              className="text-sm font-semibold text-white"
            >
              Enrollment Token Generated
            </h2>
            <p className="text-[11px] text-slate-400">
              Label:{" "}
              <span className="font-medium text-slate-200">
                {createdToken.name}
              </span>
            </p>
          </div>
        </div>

        {/* One-Time Security Warning */}
        <div className="mt-4 rounded-xl border border-amber-500/30 bg-amber-500/10 p-3.5 text-xs text-amber-200">
          <div className="flex items-start gap-2.5">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-400" />
            <div className="space-y-1 text-[11px]">
              <p className="font-semibold text-amber-300">
                One-Time Credential Reveal
              </p>
              <p className="leading-relaxed text-amber-200/90">
                Copy and store this enrollment token securely now. Vorqara hashes this secret with SHA-256 and never stores or displays it again once you close this dialog.
              </p>
            </div>
          </div>
        </div>

        {/* Raw Token Display & Copy Action */}
        <div className="mt-4 space-y-2">
          <label className="block text-[11px] font-medium uppercase tracking-wider text-slate-400">
            Raw Enrollment Token
          </label>
          <div className="flex items-stretch gap-2">
            <div className="flex-1 overflow-x-auto rounded-lg border border-slate-700 bg-[#0B1120] px-3 py-2.5 font-mono text-xs text-emerald-300 select-all">
              {createdToken.rawToken}
            </div>
            <button
              type="button"
              onClick={handleCopyToken}
              className={`inline-flex shrink-0 items-center gap-1.5 rounded-lg border px-3 py-2 text-xs font-medium transition ${
                copied
                  ? "border-emerald-500/40 bg-emerald-500/15 text-emerald-300"
                  : "border-slate-700 bg-slate-800 text-slate-200 hover:bg-slate-700 hover:text-white"
              }`}
            >
              {copied ? (
                <>
                  <Check className="h-3.5 w-3.5" />
                  <span>Copied</span>
                </>
              ) : (
                <>
                  <Copy className="h-3.5 w-3.5" />
                  <span>Copy</span>
                </>
              )}
            </button>
          </div>

          {copyError && (
            <p className="text-[11px] text-amber-300">
              Clipboard access was blocked by the browser. Select the token text above and copy it manually.
            </p>
          )}
        </div>

        {/* Token Metadata */}
        <div className="mt-4 grid grid-cols-2 gap-3 rounded-xl border border-slate-800 bg-slate-900/50 p-3.5 text-[11px]">
          <div>
            <span className="text-slate-500">Usage Limit:</span>
            <div className="mt-0.5 font-medium text-slate-200">
              {createdToken.maxUses} device
              {createdToken.maxUses === 1 ? "" : "s"}
            </div>
          </div>
          <div>
            <span className="text-slate-500">Expires At:</span>
            <div className="mt-0.5 font-medium text-slate-200">
              {formatDateTime(createdToken.expiresAt)}
            </div>
          </div>
        </div>

        {/* Enrollment API Note */}
        <div className="mt-4 flex items-start gap-2 rounded-lg border border-slate-800/80 bg-slate-900/30 p-3 text-[11px] text-slate-400">
          <KeyRound className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#60A5FA]" />
          <span>
            This token provisions new endpoints into this organization via{" "}
            <code className="text-slate-300">POST /api/agent/enroll</code>, which issues a unique per-device credential upon consumption.
          </span>
        </div>

        {/* Acknowledge & Discard from Memory */}
        <div className="mt-6 flex justify-end">
          <button
            type="button"
            onClick={onAcknowledgeAndClose}
            className="rounded-lg bg-[#2563EB] px-4 py-2 text-xs font-semibold text-white shadow-lg shadow-[#2563EB]/25 transition hover:bg-[#1D4ED8]"
          >
            Done — I Have Saved This Token
          </button>
        </div>
      </div>
    </div>
  );
}
