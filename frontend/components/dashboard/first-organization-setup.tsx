"use client";

import React, { FormEvent, useState } from "react";
import axios from "axios";
import { Building2, ShieldCheck } from "lucide-react";

import { api, Organization } from "@/lib/api";
import { useDashboard } from "@/lib/context/dashboard-context";

function slugify(value: string) {
  return value
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 50);
}

export function FirstOrganizationSetup() {
  const { user, refreshOrganizations, signOut } = useDashboard();
  const [name, setName] = useState("");
  const [slug, setSlug] = useState("");
  const [email, setEmail] = useState("");
  const [country, setCountry] = useState("Nigeria");
  const [timezone, setTimezone] = useState("Africa/Lagos");
  const [description, setDescription] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");

    const normalizedSlug = slugify(slug);
    if (normalizedSlug.length < 2) {
      setError("Use an organisation name that produces a slug of at least 2 characters.");
      return;
    }

    setSubmitting(true);
    try {
      await api.post<Organization>("/organizations", {
        name: name.trim(),
        slug: normalizedSlug,
        email: email.trim().toLowerCase(),
        country: country.trim(),
        timezone: timezone.trim(),
        ...(description.trim() ? { description: description.trim() } : {}),
      });

      await refreshOrganizations();
    } catch (err: unknown) {
      const message = axios.isAxiosError<{ message?: string | string[] }>(err)
        ? err.response?.data?.message
        : undefined;
      setError(
        Array.isArray(message)
          ? message.join(", ")
          : message || "The organisation could not be created. Please try again.",
      );
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <main className="flex min-h-screen items-center justify-center bg-[#0B1120] px-4 py-10 text-slate-100">
      <section className="w-full max-w-2xl rounded-2xl border border-slate-800 bg-[#0F172A] p-6 shadow-2xl sm:p-9">
        <div className="mb-6 flex items-center gap-3">
          <div className="flex h-12 w-12 items-center justify-center rounded-xl border border-[#2563EB]/30 bg-[#2563EB]/10">
            <Building2 className="h-6 w-6 text-[#60A5FA]" />
          </div>
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.18em] text-[#60A5FA]">
              Vorqara Endpoint
            </p>
            <h1 className="mt-1 text-xl font-semibold text-white">
              Create your first organisation
            </h1>
          </div>
        </div>

        <p className="mb-7 max-w-xl text-sm leading-6 text-slate-400">
          Welcome{user?.firstName ? `, ${user.firstName}` : ""}. Your administrator account is ready.
          Create an organisation workspace before enrolling and managing endpoints.
        </p>

        <form onSubmit={handleSubmit} className="grid gap-5 sm:grid-cols-2">
          <div className="sm:col-span-2">
            <label htmlFor="org-name" className="mb-2 block text-sm font-medium text-slate-200">
              Organisation name
            </label>
            <input
              id="org-name"
              required
              minLength={2}
              maxLength={100}
              value={name}
              onChange={(event) => {
                const nextName = event.target.value;
                setName(nextName);
                setSlug(slugify(nextName));
              }}
              placeholder="Your company name"
              className="h-11 w-full rounded-lg border border-slate-700 bg-[#0B1120] px-3 text-sm text-white outline-none transition placeholder:text-slate-500 focus:border-[#3B82F6] focus:ring-2 focus:ring-[#2563EB]/20"
            />
          </div>

          <div>
            <label htmlFor="org-slug" className="mb-2 block text-sm font-medium text-slate-200">
              Workspace identifier
            </label>
            <input
              id="org-slug"
              required
              minLength={2}
              maxLength={50}
              pattern="[a-z0-9]+(-[a-z0-9]+)*"
              value={slug}
              onChange={(event) => setSlug(event.target.value.toLowerCase())}
              placeholder="company-name"
              className="h-11 w-full rounded-lg border border-slate-700 bg-[#0B1120] px-3 text-sm text-white outline-none transition placeholder:text-slate-500 focus:border-[#3B82F6] focus:ring-2 focus:ring-[#2563EB]/20"
            />
            <p className="mt-1 text-[11px] text-slate-500">Lowercase letters, numbers, and hyphens.</p>
          </div>

          <div>
            <label htmlFor="org-email" className="mb-2 block text-sm font-medium text-slate-200">
              Organisation email
            </label>
            <input
              id="org-email"
              type="email"
              required
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              placeholder="admin@company.com"
              className="h-11 w-full rounded-lg border border-slate-700 bg-[#0B1120] px-3 text-sm text-white outline-none transition placeholder:text-slate-500 focus:border-[#3B82F6] focus:ring-2 focus:ring-[#2563EB]/20"
            />
          </div>

          <div>
            <label htmlFor="org-country" className="mb-2 block text-sm font-medium text-slate-200">
              Country
            </label>
            <input
              id="org-country"
              required
              value={country}
              onChange={(event) => setCountry(event.target.value)}
              className="h-11 w-full rounded-lg border border-slate-700 bg-[#0B1120] px-3 text-sm text-white outline-none focus:border-[#3B82F6] focus:ring-2 focus:ring-[#2563EB]/20"
            />
          </div>

          <div>
            <label htmlFor="org-timezone" className="mb-2 block text-sm font-medium text-slate-200">
              Time zone
            </label>
            <input
              id="org-timezone"
              required
              value={timezone}
              onChange={(event) => setTimezone(event.target.value)}
              placeholder="Africa/Lagos"
              className="h-11 w-full rounded-lg border border-slate-700 bg-[#0B1120] px-3 text-sm text-white outline-none focus:border-[#3B82F6] focus:ring-2 focus:ring-[#2563EB]/20"
            />
          </div>

          <div className="sm:col-span-2">
            <label htmlFor="org-description" className="mb-2 block text-sm font-medium text-slate-200">
              Description <span className="font-normal text-slate-500">(optional)</span>
            </label>
            <textarea
              id="org-description"
              rows={3}
              maxLength={500}
              value={description}
              onChange={(event) => setDescription(event.target.value)}
              placeholder="A short description of this organisation"
              className="w-full rounded-lg border border-slate-700 bg-[#0B1120] px-3 py-2.5 text-sm text-white outline-none transition placeholder:text-slate-500 focus:border-[#3B82F6] focus:ring-2 focus:ring-[#2563EB]/20"
            />
          </div>

          {error && (
            <div role="alert" className="sm:col-span-2 rounded-lg border border-red-900/60 bg-red-950/30 px-4 py-3 text-sm text-red-300">
              {error}
            </div>
          )}

          <div className="sm:col-span-2 flex flex-col-reverse gap-3 border-t border-slate-800 pt-5 sm:flex-row sm:items-center sm:justify-between">
            <button
              type="button"
              onClick={signOut}
              className="rounded-lg px-4 py-2.5 text-sm text-slate-400 transition hover:bg-slate-800 hover:text-white"
            >
              Sign out
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="inline-flex items-center justify-center gap-2 rounded-lg bg-[#2563EB] px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-[#1D4ED8] disabled:cursor-not-allowed disabled:opacity-60"
            >
              <ShieldCheck className="h-4 w-4" />
              {submitting ? "Creating workspace..." : "Create organisation"}
            </button>
          </div>
        </form>
      </section>
    </main>
  );
}
