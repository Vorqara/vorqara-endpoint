"use client";

import React from "react";
import Image from "next/image";
import { Menu, Shield } from "lucide-react";
import { useDashboard } from "@/lib/context/dashboard-context";

interface HeaderProps {
  onOpenMobileMenu: () => void;
}

export function Header({ onOpenMobileMenu }: HeaderProps) {
  const { activeOrg } = useDashboard();

  return (
    <header className="sticky top-0 z-30 flex h-16 w-full items-center justify-between border-b border-slate-800 bg-[#0F172A]/90 px-4 backdrop-blur-md sm:px-6 lg:px-8">
      {/* Left: Mobile Menu Trigger + Breadcrumb */}
      <div className="flex items-center gap-3">
        <button
          type="button"
          onClick={onOpenMobileMenu}
          className="flex h-9 w-9 items-center justify-center rounded-lg border border-slate-800 text-slate-400 transition hover:bg-slate-800 hover:text-white lg:hidden"
          aria-label="Open mobile navigation"
        >
          <Menu className="h-5 w-5" />
        </button>

        <div className="flex items-center gap-2 text-xs">
          <Image
            src="/brand/endpoint/endpoint-icon-monochrome.svg"
            alt=""
            width={20}
            height={20}
            className="h-5 w-5 brightness-0 invert"
            aria-hidden="true"
          />
          <span className="font-medium text-slate-400">Endpoint Console</span>
          {activeOrg && (
            <>
              <span className="text-slate-600">/</span>
              <span className="font-semibold text-slate-200">
                {activeOrg.name}
              </span>
            </>
          )}
        </div>
      </div>

      {/* Right: Security Status Pill */}
      <div className="flex items-center gap-3">
        <div className="hidden items-center gap-2 rounded-full border border-slate-800 bg-slate-900/80 px-3 py-1 text-xs text-slate-300 sm:flex">
          <span className="relative flex h-2 w-2">
            <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400 opacity-75" />
            <span className="relative inline-flex h-2 w-2 rounded-full bg-emerald-500" />
          </span>
          <Shield className="h-3.5 w-3.5 text-[#60A5FA]" />
          <span className="text-[11px] font-medium text-slate-300">
            Tenant Isolated
          </span>
        </div>
      </div>
    </header>
  );
}
