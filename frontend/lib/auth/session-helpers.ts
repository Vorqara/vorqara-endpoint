import type { Organization } from "../types";

export const ACCESS_TOKEN_STORAGE_KEY = "vorqara_access_token";
export const ACTIVE_ORG_STORAGE_KEY = "vorqara_active_org_id";

export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

export interface QueryCacheLike {
  clear(): void;
}

function resolveStorage(storage?: StorageLike | null): StorageLike | null {
  if (storage !== undefined) return storage;
  if (typeof window !== "undefined" && window.localStorage) {
    return window.localStorage;
  }
  return null;
}

/**
 * Clears any stale organization selection and cached queries prior to
 * authenticating a new session so a previous user's organization cannot leak.
 */
export function prepareFreshLoginSession(
  queryCache?: QueryCacheLike | null,
  storage?: StorageLike | null,
): void {
  const store = resolveStorage(storage);
  if (store) {
    store.removeItem(ACTIVE_ORG_STORAGE_KEY);
  }
  if (queryCache) {
    queryCache.clear();
  }
}

/**
 * Stores a newly issued access token while clearing any stale active
 * organization selection so membership reconciliation selects from the new user.
 */
export function establishAuthenticatedSession(
  accessToken: string,
  queryCache?: QueryCacheLike | null,
  storage?: StorageLike | null,
): void {
  const store = resolveStorage(storage);
  if (store) {
    store.removeItem(ACTIVE_ORG_STORAGE_KEY);
    store.setItem(ACCESS_TOKEN_STORAGE_KEY, accessToken);
  }
  if (queryCache) {
    queryCache.clear();
  }
}

/**
 * Clears access token, organization selection, and React Query cache on sign-out.
 */
export function clearAuthenticatedSession(
  queryCache?: QueryCacheLike | null,
  storage?: StorageLike | null,
): void {
  const store = resolveStorage(storage);
  if (store) {
    store.removeItem(ACCESS_TOKEN_STORAGE_KEY);
    store.removeItem(ACTIVE_ORG_STORAGE_KEY);
  }
  if (queryCache) {
    queryCache.clear();
  }
}

/**
 * Reconciles persisted active organization selection against the authenticated
 * user's authorized organization memberships.
 */
export function reconcileActiveOrganization(
  organizations: Organization[],
  storage?: StorageLike | null,
): Organization | null {
  const store = resolveStorage(storage);

  if (!organizations || organizations.length === 0) {
    if (store) {
      store.removeItem(ACTIVE_ORG_STORAGE_KEY);
    }
    return null;
  }

  const storedId = store ? store.getItem(ACTIVE_ORG_STORAGE_KEY) : null;
  const matched = storedId
    ? organizations.find((org) => org.id === storedId)
    : undefined;

  const selected = matched || organizations[0];
  if (store) {
    store.setItem(ACTIVE_ORG_STORAGE_KEY, selected.id);
  }
  return selected;
}
