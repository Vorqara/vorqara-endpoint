import { api, User } from "@/lib/api";
import { setAccessToken, clearAccessToken, clearActiveOrganizationId } from "./auth";

export interface LoginCredentials {
  email: string;
  password: string;
}

export interface LoginResponse {
  accessToken: string;
  user?: User;
  tokenType?: string;
  expiresIn?: string | number;
}

export async function login(
  credentials: LoginCredentials,
): Promise<LoginResponse> {
  const response = await api.post<LoginResponse>(
    "/auth/login",
    credentials,
  );

  const data = response.data;

  setAccessToken(data.accessToken);

  return data;
}

export function logout(): void {
  clearAccessToken();
  clearActiveOrganizationId();
}
