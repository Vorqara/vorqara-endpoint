"use client";

import React from "react";
import Link from "next/link";
import Image from "next/image";
import { usePathname } from "next/navigation";
import {
  KeyRound,
  Laptop,
  LayoutDashboard,
  LogOut,
  ShieldCheck,
  Users,
} from "lucide-react";
import { useDashboard } from "@/lib/context/dashboard-context";
import { OrgSwitcher } from "./org-switcher";

const NAV_ITEMS = [
  {
    label: "Overview",
    href: "/dashboard",
    icon: LayoutDashboard,
    exact: true,
  },
  {
    label: "Endpoints",
    href: "/dashboard/devices",
    icon: Laptop,
    exact: false,
  },
  {
    label: "Enrollment",
    href: "/dashboard/enrollment",
    icon: KeyRound,
    exact: false,
  },
  {
    label: "Security",
    href: "/dashboard/security",
    icon: ShieldCheck,
    exact: false,
  },
  {
    label: "Administration",
    href: "/dashboard/admin",
    icon: Users,
    exact: false,
  },
];

interface SidebarProps {
  onCloseMobile?: () => void;
}

export function Sidebar({ onCloseMobile }: SidebarProps) {
  const pathname = usePathname();
  const { user, signOut } = useDashboard();

  function isItemActive(href: string, exact: boolean) {
    if (exact) {
      return pathname === href;
    }
    return pathname.startsWith(href);
  }

  const userInitials = user
    ? `${user.firstName?.[0] || ""}${user.lastName?.[0] || ""}`.toUpperCase() ||
      "U"
    : "--";

  return (
    <aside className="flex h-full w-64 flex-col border-r border-slate-800 bg-[#0F172A] text-slate-200">
      {/* 1. Brand Logo */}
      <div className="flex h-16 items-center gap-3 border-b border-slate-800 px-5">
        <Image
          src="/brand/endpoint/endpoint-app-icon.svg"
          alt="Vorqara Endpoint icon"
          width={32}
          height={32}
          className="h-8 w-8"
          priority
        />
        <div className="flex flex-col">
          <span className="text-base font-semibold tracking-[-0.03em] text-white">
            Vorqara
          </span>
          <span className="text-[10px] font-medium uppercase tracking-wider text-[#60A5FA]">
            Endpoint Security
          </span>
        </div>
      </div>

      {/* 2. Organization Switcher */}
      <div className="border-b border-slate-800/80 p-3.5">
        <OrgSwitcher />
      </div>

      {/* 3. Navigation Links */}
      <nav className="flex-1 space-y-1 overflow-y-auto px-3 py-4" aria-label="Sidebar Navigation">
        <div className="px-3 pb-2 text-[10px] font-semibold uppercase tracking-wider text-slate-500">
          Management
        </div>

        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const active = isItemActive(item.href, item.exact);

          return (
            <Link
              key={item.href}
              href={item.href}
              onClick={onCloseMobile}
              className={`group flex items-center gap-3 rounded-lg px-3 py-2 text-xs font-medium transition ${
                active
                  ? "bg-[#2563EB]/15 text-[#60A5FA] border-l-2 border-[#3B82F6]"
                  : "text-slate-400 hover:bg-slate-800/60 hover:text-slate-100"
              }`}
            >
              <Icon
                className={`h-4 w-4 shrink-0 transition ${
                  active
                    ? "text-[#60A5FA]"
                    : "text-slate-500 group-hover:text-slate-300"
                }`}
              />
              <span>{item.label}</span>
            </Link>
          );
        })}
      </nav>

      {/* 4. Authenticated User Profile & Sign-Out */}
      <div className="border-t border-slate-800 p-3.5">
        <div className="flex items-center justify-between gap-3 rounded-lg bg-slate-900/60 p-2.5">
          <div className="flex min-w-0 items-center gap-2.5">
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[#2563EB]/20 text-xs font-bold text-[#60A5FA] border border-[#2563EB]/40">
              {userInitials}
            </div>

            <div className="min-w-0 flex-1">
              <div className="truncate text-xs font-semibold text-slate-100">
                {user ? `${user.firstName} ${user.lastName}` : "Authenticated User"}
              </div>
              <div className="truncate text-[10px] text-slate-400">
                {user?.email || "user@vorqara.com"}
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={signOut}
            className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md text-slate-400 transition hover:bg-slate-800 hover:text-red-400 focus:outline-none focus:ring-1 focus:ring-red-400"
            title="Sign out of Vorqara"
          >
            <LogOut className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>
    </aside>
  );
}
