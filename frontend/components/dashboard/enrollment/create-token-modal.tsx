"use client";

import React, { FormEvent, useState } from "react";
import { AlertTriangle, KeyRound, Loader2, X } from "lucide-react";
import { CreateEnrollmentTokenInput } from "@/lib/api";

interface CreateTokenModalProps {
  isOpen: boolean;
  isPending: boolean;
  errorMessage: string | null;
  organizationName: string;
  onClose: () => void;
  onSubmit: (input: CreateEnrollmentTokenInput) => void;
}

export function CreateTokenModal({
  isOpen,
  isPending,
  errorMessage,
  organizationName,
  onClose,
  onSubmit,
}: CreateTokenModalProps) {
  const [name, setName] = useState("");
  const [maxUses, setMaxUses] = useState("1");
  const [expiresInDays, setExpiresInDays] = useState("14");
  const [validationError, setValidationError] = useState<string | null>(null);

  if (!isOpen) return null;

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setValidationError(null);

    const trimmedName = name.trim();
    if (!trimmedName) {
      setValidationError("Token name is required.");
      return;
    }

    const parsedMaxUses = Number(maxUses);
    if (
      !Number.isInteger(parsedMaxUses) ||
      parsedMaxUses < 1 ||
      parsedMaxUses > 10000
    ) {
      setValidationError("Maximum uses must be a whole number between 1 and 10,000.");
      return;
    }

    const parsedExpiry = Number(expiresInDays);
    if (
      !Number.isInteger(parsedExpiry) ||
      parsedExpiry < 1 ||
      parsedExpiry > 365
    ) {
      setValidationError("Expiration lifespan must be a whole number between 1 and 365 days.");
      return;
    }

    onSubmit({
      name: trimmedName,
      maxUses: parsedMaxUses,
      expiresInDays: parsedExpiry,
    });
  }

  const displayedError = validationError || errorMessage;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="create-enrollment-token-title"
    >
      <div className="w-full max-w-md rounded-2xl border border-slate-800 bg-[#0F172A] p-6 shadow-2xl">
        {/* Header */}
        <div className="flex items-start justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-[#2563EB]/30 bg-[#2563EB]/15 text-[#60A5FA]">
              <KeyRound className="h-5 w-5" />
            </div>
            <div>
              <h2
                id="create-enrollment-token-title"
                className="text-sm font-semibold text-white"
              >
                Generate Enrollment Token
              </h2>
              <p className="text-[11px] text-slate-400">
                Organization: <span className="text-slate-200">{organizationName}</span>
              </p>
            </div>
          </div>

          <button
            type="button"
            disabled={isPending}
            onClick={onClose}
            aria-label="Close token creation modal"
            className="rounded-lg p-1 text-slate-400 transition hover:bg-slate-800 hover:text-white disabled:opacity-50"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="mt-5 space-y-4">
          {/* Token Label */}
          <div>
            <label
              htmlFor="token-name"
              className="block text-xs font-medium text-slate-300"
            >
              Token Label <span className="text-rose-400">*</span>
            </label>
            <input
              id="token-name"
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              disabled={isPending}
              placeholder="e.g., HQ Windows 11 Workstations"
              required
              className="mt-1.5 w-full rounded-lg border border-slate-800 bg-[#0B1120] px-3 py-2 text-xs text-slate-100 placeholder:text-slate-500 focus:border-[#2563EB] focus:outline-none focus:ring-1 focus:ring-[#2563EB] disabled:opacity-50"
            />
          </div>

          {/* Max Uses & Expiration Grid */}
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label
                htmlFor="token-max-uses"
                className="block text-xs font-medium text-slate-300"
              >
                Max Enrollments
              </label>
              <input
                id="token-max-uses"
                type="number"
                min={1}
                max={10000}
                step={1}
                value={maxUses}
                onChange={(e) => setMaxUses(e.target.value)}
                disabled={isPending}
                className="mt-1.5 w-full rounded-lg border border-slate-800 bg-[#0B1120] px-3 py-2 text-xs text-slate-100 focus:border-[#2563EB] focus:outline-none focus:ring-1 focus:ring-[#2563EB] disabled:opacity-50"
              />
              <p className="mt-1 text-[10px] text-slate-500">
                1 = single-use (max 10,000)
              </p>
            </div>

            <div>
              <label
                htmlFor="token-expires-days"
                className="block text-xs font-medium text-slate-300"
              >
                Expires In (Days)
              </label>
              <input
                id="token-expires-days"
                type="number"
                min={1}
                max={365}
                step={1}
                value={expiresInDays}
                onChange={(e) => setExpiresInDays(e.target.value)}
                disabled={isPending}
                className="mt-1.5 w-full rounded-lg border border-slate-800 bg-[#0B1120] px-3 py-2 text-xs text-slate-100 focus:border-[#2563EB] focus:outline-none focus:ring-1 focus:ring-[#2563EB] disabled:opacity-50"
              />
              <p className="mt-1 text-[10px] text-slate-500">
                1 to 365 days (default 14)
              </p>
            </div>
          </div>

          <div className="rounded-lg border border-slate-800/80 bg-slate-900/50 p-3 text-[11px] text-slate-400">
            The raw cryptographic enrollment token will be revealed{" "}
            <strong className="text-slate-200">exactly once</strong> after creation. Vorqara stores only a SHA-256 hash on the server.
          </div>

          {displayedError && (
            <div className="flex items-start gap-2 rounded-lg border border-rose-500/40 bg-rose-950/40 p-3 text-[11px] text-rose-300">
              <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-rose-400" />
              <span>{displayedError}</span>
            </div>
          )}

          {/* Actions */}
          <div className="flex items-center justify-end gap-2.5 pt-2">
            <button
              type="button"
              disabled={isPending}
              onClick={onClose}
              className="rounded-lg border border-slate-700 bg-slate-900 px-3.5 py-2 text-xs font-medium text-slate-300 transition hover:bg-slate-800 hover:text-white disabled:opacity-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isPending}
              className="inline-flex items-center gap-2 rounded-lg bg-[#2563EB] px-4 py-2 text-xs font-semibold text-white shadow-lg shadow-[#2563EB]/25 transition hover:bg-[#1D4ED8] disabled:opacity-60"
            >
              {isPending ? (
                <>
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  <span>Generating...</span>
                </>
              ) : (
                <>
                  <KeyRound className="h-3.5 w-3.5" />
                  <span>Generate Token</span>
                </>
              )}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
