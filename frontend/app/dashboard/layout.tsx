"use client";

import React, { useState } from "react";
import Image from "next/image";
import { X } from "lucide-react";
import {
  DashboardProvider,
  useDashboard,
} from "@/lib/context/dashboard-context";
import { Sidebar } from "@/components/dashboard/sidebar";
import { Header } from "@/components/dashboard/header";
import { FirstOrganizationSetup } from "@/components/dashboard/first-organization-setup";

function DashboardLayoutContent({
  children,
}: {
  children: React.ReactNode;
}) {
  const { loadingAuth, loadingOrgs, organizations, orgError, user, signOut } = useDashboard();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  // 1. Session verification loading state
  if (loadingAuth) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center bg-[#0B1120] text-slate-200">
        <div className="flex flex-col items-center gap-4">
          <div className="relative flex h-14 w-14 items-center justify-center rounded-2xl bg-[#0F172A] border border-slate-800 shadow-xl shadow-[#2563EB]/10">
            <Image
              src="/brand/endpoint/endpoint-app-icon.svg"
              alt="Vorqara Endpoint"
              width={32}
              height={32}
              className="h-8 w-8 animate-pulse"
              priority
            />
          </div>
          <div className="flex flex-col items-center gap-1">
            <span className="text-sm font-semibold tracking-[-0.02em] text-white">
              Vorqara Endpoint
            </span>
            <span className="text-xs text-slate-400">
              Verifying authenticated session...
            </span>
          </div>
        </div>
      </div>
    );
  }

  // 2. Authenticated Dashboard Shell
  // A newly seeded platform administrator has no tenant until the first one is created.
  if (!loadingOrgs && !orgError && organizations.length === 0) {
    if (user?.role === "SUPER_ADMIN") {
      return <FirstOrganizationSetup />;
    }

    return (
      <div className="flex min-h-screen items-center justify-center bg-[#0B1120] px-6 text-center text-slate-200">
        <div className="max-w-md rounded-2xl border border-slate-800 bg-[#0F172A] p-8">
          <h1 className="text-lg font-semibold text-white">No organisation assigned</h1>
          <p className="mt-3 text-sm leading-6 text-slate-400">
            Your account is not currently a member of an organisation. Contact your platform administrator for an invitation.
          </p>
          <button
            type="button"
            onClick={signOut}
            className="mt-6 rounded-lg border border-slate-700 px-4 py-2 text-sm text-slate-300 transition hover:bg-slate-800 hover:text-white"
          >
            Sign out
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="flex h-screen overflow-hidden bg-[#0B1120]">
      {/* Desktop Persistent Sidebar */}
      <div className="hidden lg:flex lg:shrink-0">
        <Sidebar />
      </div>

      {/* Mobile Drawer Navigation */}
      {mobileMenuOpen && (
        <div className="relative z-50 lg:hidden">
          {/* Backdrop */}
          <div
            className="fixed inset-0 bg-black/80 backdrop-blur-sm transition-opacity"
            onClick={() => setMobileMenuOpen(false)}
            aria-hidden="true"
          />

          {/* Drawer */}
          <div className="fixed inset-y-0 left-0 flex w-72 max-w-full">
            <div className="relative flex w-full flex-col bg-[#0F172A]">
              {/* Close Button */}
              <div className="absolute right-2 top-3 z-10">
                <button
                  type="button"
                  onClick={() => setMobileMenuOpen(false)}
                  className="flex h-9 w-9 items-center justify-center rounded-lg border border-slate-800 text-slate-400 hover:bg-slate-800 hover:text-white"
                  aria-label="Close mobile navigation"
                >
                  <X className="h-5 w-5" />
                </button>
              </div>

              <Sidebar onCloseMobile={() => setMobileMenuOpen(false)} />
            </div>
          </div>
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex flex-1 flex-col overflow-hidden">
        <Header onOpenMobileMenu={() => setMobileMenuOpen(true)} />

        <main className="flex-1 overflow-y-auto bg-[#0B1120] p-4 sm:p-6 lg:p-8">
          <div className="mx-auto max-w-7xl">
            {process.env.NEXT_PUBLIC_DASHBOARD_PREVIEW === "true" && (
              <div className="mb-5 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-500/30 bg-amber-500/10 px-4 py-3 text-xs text-amber-200">
                <div>
                  <span className="font-semibold tracking-wide">READ-ONLY PREVIEW</span>
                  <span className="ml-2 text-amber-100/80">Synthetic sample data · No live backend connected · Changes are disabled</span>
                </div>
                <span className="rounded-md border border-amber-400/30 px-2 py-1 text-[10px] font-semibold uppercase tracking-wider">Demo environment</span>
              </div>
            )}
            {children}
          </div>
        </main>
      </div>
    </div>
  );
}

export default function DashboardLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <DashboardProvider>
      <DashboardLayoutContent>{children}</DashboardLayoutContent>
    </DashboardProvider>
  );
}
