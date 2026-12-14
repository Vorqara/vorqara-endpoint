const ACCESS_TOKEN_KEY = "vorqara_access_token";
const ACTIVE_ORG_KEY = "vorqara_active_org_id";

export function setAccessToken(token: string): void {
  if (typeof window === "undefined") {
    return;
  }

  localStorage.setItem(ACCESS_TOKEN_KEY, token);
}

export function getAccessToken(): string | null {
  if (typeof window === "undefined") {
    return null;
  }

  return localStorage.getItem(ACCESS_TOKEN_KEY);
}

export function clearAccessToken(): void {
  if (typeof window === "undefined") {
    return;
  }

  localStorage.removeItem(ACCESS_TOKEN_KEY);
}

export function isAuthenticated(): boolean {
  return Boolean(getAccessToken());
}

export function setActiveOrganizationId(orgId: string): void {
  if (typeof window === "undefined") {
    return;
  }

  localStorage.setItem(ACTIVE_ORG_KEY, orgId);
}

export function getActiveOrganizationId(): string | null {
  if (typeof window === "undefined") {
    return null;
  }

  return localStorage.getItem(ACTIVE_ORG_KEY);
}

export function clearActiveOrganizationId(): void {
  if (typeof window === "undefined") {
    return;
  }

  localStorage.removeItem(ACTIVE_ORG_KEY);
}
