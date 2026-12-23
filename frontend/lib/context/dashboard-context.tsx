"use client";

import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
} from "react";
import { useRouter } from "next/navigation";
import { useQueryClient } from "@tanstack/react-query";
import { api, Organization, User } from "@/lib/api";
import {
  clearActiveOrganizationId,
  getAccessToken,
  setActiveOrganizationId,
} from "@/lib/auth/auth";
import {
  clearAuthenticatedSession,
  reconcileActiveOrganization,
} from "@/lib/auth/session-helpers";

interface DashboardContextValue {
  user: User | null;
  organizations: Organization[];
  activeOrg: Organization | null;
  activeOrgId: string | null;
  loadingAuth: boolean;
  loadingOrgs: boolean;
  orgError: string | null;
  switchOrganization: (orgId: string) => void;
  refreshOrganizations: () => Promise<void>;
  signOut: () => void;
}

const DashboardContext = createContext<DashboardContextValue | undefined>(
  undefined,
);

export function DashboardProvider({
  children,
}: {
  children: React.ReactNode;
}) {
  const router = useRouter();
  const queryClient = useQueryClient();

  const [user, setUser] = useState<User | null>(PREVIEW_MODE ? PREVIEW_USER : null);
  const [organizations, setOrganizations] = useState<Organization[]>(PREVIEW_MODE ? [PREVIEW_ORGANIZATION] : []);
  const [activeOrg, setActiveOrg] = useState<Organization | null>(PREVIEW_MODE ? PREVIEW_ORGANIZATION : null);
  const [activeOrgId, setActiveOrgIdState] = useState<string | null>(PREVIEW_MODE ? PREVIEW_ORGANIZATION.id : null);

  const [loadingAuth, setLoadingAuth] = useState(!PREVIEW_MODE);
  const [loadingOrgs, setLoadingOrgs] = useState(!PREVIEW_MODE);
  const [orgError, setOrgError] = useState<string | null>(null);

  const signOut = useCallback(() => {
    clearAuthenticatedSession(queryClient);
    setUser(null);
    setOrganizations([]);
    setActiveOrg(null);
    setActiveOrgIdState(null);
    router.replace("/");
  }, [queryClient, router]);

  // 1. Load organizations helper
  const loadOrganizations = useCallback(async () => {
    setLoadingOrgs(true);
    setOrgError(null);

    try {
      const response = await api.get<Organization[]>("/organizations");
      const orgList = response.data || [];
      setOrganizations(orgList);

      const selected = reconcileActiveOrganization(orgList);
      setActiveOrg(selected);
      setActiveOrgIdState(selected ? selected.id : null);
    } catch (err: unknown) {
      const errorMsg =
        err instanceof Error ? err.message : "Failed to load organizations";
      setOrgError(errorMsg);
      setActiveOrg(null);
      setActiveOrgIdState(null);
      clearActiveOrganizationId();
    } finally {
      setLoadingOrgs(false);
    }
  }, []);

  // 2. Authenticate user, load profile, then load tenant organizations
  useEffect(() => {
    let isMounted = true;

    async function initializeSession() {
      const token = getAccessToken();
      if (!token) {
        clearAuthenticatedSession(queryClient);
        router.replace("/");
        return;
      }

      try {
        const response = await api.get<User>("/auth/profile");
        if (!isMounted) return;

        setUser(response.data);
        setLoadingAuth(false);
        await loadOrganizations();
      } catch {
        if (isMounted) {
          signOut();
        }
      }
    }

    void initializeSession();

    return () => {
      isMounted = false;
    };
  }, [queryClient, router, signOut, loadOrganizations]);

  // 3. Switch active organization
  const switchOrganization = useCallback(
    (orgId: string) => {
      const target = organizations.find((o) => o.id === orgId);
      if (!target) return;

      setActiveOrg(target);
      setActiveOrgIdState(target.id);
      setActiveOrganizationId(target.id);

      // Trigger router refresh to allow all server/client components to re-query with new X-Organization-Id
      router.refresh();
    },
    [organizations, router],
  );

  const value: DashboardContextValue = {
    user,
    organizations,
    activeOrg,
    activeOrgId,
    loadingAuth,
    loadingOrgs,
    orgError,
    switchOrganization,
    refreshOrganizations: loadOrganizations,
    signOut,
  };

  return (
    <DashboardContext.Provider value={value}>
      {children}
    </DashboardContext.Provider>
  );
}

export function useDashboard() {
  const context = useContext(DashboardContext);
  if (!context) {
    throw new Error("useDashboard must be used within a DashboardProvider");
  }
  return context;
}
