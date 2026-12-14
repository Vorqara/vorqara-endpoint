"use client";

import React, { useEffect, useRef, useState } from "react";
import { Building2, Check, ChevronDown, RefreshCw } from "lucide-react";
import { useDashboard } from "@/lib/context/dashboard-context";

export function OrgSwitcher() {
  const {
    organizations,
    activeOrg,
    loadingOrgs,
    orgError,
    switchOrganization,
    refreshOrganizations,
  } = useDashboard();

  const [isOpen, setIsOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  // Close dropdown on click outside
  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (
        containerRef.current &&
        !containerRef.current.contains(event.target as Node)
      ) {
        setIsOpen(false);
      }
    }

    if (isOpen) {
      document.addEventListener("mousedown", handleClickOutside);
    }
    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
    };
  }, [isOpen]);

  // Loading skeleton
  if (loadingOrgs) {
    return (
      <div className="flex items-center gap-3 rounded-lg border border-slate-800 bg-slate-900/60 p-2.5 animate-pulse">
        <div className="h-8 w-8 rounded-md bg-slate-800" />
        <div className="flex-1 space-y-1.5">
          <div className="h-3 w-24 rounded bg-slate-800" />
          <div className="h-2.5 w-16 rounded bg-slate-800" />
        </div>
      </div>
    );
  }

  // Error state
  if (orgError) {
    return (
      <div className="flex items-center justify-between gap-2 rounded-lg border border-red-900/50 bg-red-950/30 p-2.5 text-xs text-red-300">
        <span className="truncate">Failed to load organizations</span>
        <button
          type="button"
          onClick={() => refreshOrganizations()}
          className="rounded p-1 hover:bg-red-900/40 text-red-200"
          title="Retry"
        >
          <RefreshCw className="h-3.5 w-3.5" />
        </button>
      </div>
    );
  }

  // No organizations
  if (organizations.length === 0) {
    return (
      <div className="rounded-lg border border-slate-800 bg-slate-900/40 p-2.5 text-xs text-slate-400">
        <div className="flex items-center gap-2">
          <Building2 className="h-4 w-4 text-slate-500" />
          <span>No organization assigned</span>
        </div>
      </div>
    );
  }

  // Single organization
  if (organizations.length === 1 && activeOrg) {
    return (
      <div className="flex items-center gap-3 rounded-lg border border-slate-800 bg-slate-900/80 p-2.5">
        <div className="flex h-8 w-8 items-center justify-center rounded-md bg-[#2563EB]/15 text-[#60A5FA] border border-[#2563EB]/30">
          <Building2 className="h-4 w-4" />
        </div>
        <div className="min-w-0 flex-1">
          <div className="truncate text-xs font-semibold text-slate-100">
            {activeOrg.name}
          </div>
          <div className="flex items-center gap-1.5 text-[11px] text-slate-400">
            <span className="truncate">{activeOrg.slug}</span>
            <span className="inline-block h-1 w-1 rounded-full bg-slate-600" />
            <span className="text-[10px] uppercase tracking-wider text-emerald-400">
              {activeOrg.status}
            </span>
          </div>
        </div>
      </div>
    );
  }

  // Multiple organizations (Interactive Switcher)
  return (
    <div ref={containerRef} className="relative">
      <button
        type="button"
        onClick={() => setIsOpen((prev) => !prev)}
        className="flex w-full items-center gap-3 rounded-lg border border-slate-800 bg-slate-900/80 p-2.5 text-left transition hover:border-slate-700 hover:bg-slate-900 focus:outline-none focus:ring-1 focus:ring-[#2563EB]"
        aria-expanded={isOpen}
        aria-haspopup="listbox"
      >
        <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md bg-[#2563EB]/15 text-[#60A5FA] border border-[#2563EB]/30">
          <Building2 className="h-4 w-4" />
        </div>

        <div className="min-w-0 flex-1">
          <div className="truncate text-xs font-semibold text-slate-100">
            {activeOrg ? activeOrg.name : "Select Organization"}
          </div>
          <div className="flex items-center gap-1.5 text-[11px] text-slate-400">
            <span className="truncate">{activeOrg?.slug}</span>
            {activeOrg?.status && (
              <>
                <span className="inline-block h-1 w-1 rounded-full bg-slate-600" />
                <span className="text-[10px] uppercase tracking-wider text-emerald-400">
                  {activeOrg.status}
                </span>
              </>
            )}
          </div>
        </div>

        <ChevronDown
          className={`h-4 w-4 shrink-0 text-slate-400 transition-transform duration-200 ${
            isOpen ? "rotate-180 text-white" : ""
          }`}
        />
      </button>

      {isOpen && (
        <div className="absolute left-0 right-0 top-full z-50 mt-1.5 max-h-60 overflow-y-auto rounded-lg border border-slate-800 bg-[#0F172A] p-1 shadow-2xl shadow-black/80">
          <div className="px-2.5 py-1.5 text-[10px] font-semibold uppercase tracking-wider text-slate-400">
            Switch Organization
          </div>

          <div role="listbox" className="space-y-0.5">
            {organizations.map((org) => {
              const isSelected = activeOrg?.id === org.id;

              return (
                <button
                  key={org.id}
                  type="button"
                  onClick={() => {
                    switchOrganization(org.id);
                    setIsOpen(false);
                  }}
                  role="option"
                  aria-selected={isSelected}
                  className={`flex w-full items-center justify-between gap-2 rounded-md px-2.5 py-2 text-left text-xs transition ${
                    isSelected
                      ? "bg-[#2563EB]/15 text-[#60A5FA]"
                      : "text-slate-300 hover:bg-slate-800/70 hover:text-white"
                  }`}
                >
                  <div className="min-w-0 flex-1">
                    <div className="truncate font-medium">{org.name}</div>
                    <div className="text-[10px] text-slate-400">
                      {org.slug} • {org.subscriptionPlan}
                    </div>
                  </div>

                  {isSelected && (
                    <Check className="h-4 w-4 shrink-0 text-[#60A5FA]" />
                  )}
                </button>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
