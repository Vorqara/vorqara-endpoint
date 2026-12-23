import axios, { AxiosError, AxiosHeaders } from "axios";
import { previewDataForUrl } from "@/lib/preview/preview-data";

export * from "./types";

// Hosted previews must never send API requests to a developer's localhost.
// Set NEXT_PUBLIC_API_URL to the deployed API origin plus /api when available.
const API_BASE_URL = process.env.NEXT_PUBLIC_API_URL?.trim() || "/api";
const PREVIEW_MODE = process.env.NEXT_PUBLIC_DASHBOARD_PREVIEW === "true";

export const api = axios.create({
  baseURL: API_BASE_URL,
  headers: {
    "Content-Type": "application/json",
    Accept: "application/json",
  },
  ...(PREVIEW_MODE
    ? {
        adapter: async (config) => {
          if ((config.method || "get").toLowerCase() !== "get") {
            const response = {
              data: { message: "This action is disabled in the read-only dashboard preview." },
              status: 403,
              statusText: "Forbidden",
              headers: new AxiosHeaders(),
              config,
            };
            throw new AxiosError(
              "Read-only preview: write operations are disabled.",
              AxiosError.ERR_BAD_REQUEST,
              config,
              undefined,
              response,
            );
          }

          return {
            data: previewDataForUrl(config.url || ""),
            status: 200,
            statusText: "OK",
            headers: new AxiosHeaders(),
            config,
          };
        },
      }
    : {}),
});

api.interceptors.request.use(
  (config) => {
    if (typeof window !== "undefined" && !PREVIEW_MODE) {
      const token = localStorage.getItem("vorqara_access_token");
      if (token) {
        config.headers.Authorization = `Bearer ${token}`;
      }

      const activeOrgId = localStorage.getItem("vorqara_active_org_id");
      if (activeOrgId) {
        config.headers["X-Organization-Id"] = activeOrgId;
      }
    }

    return config;
  },
  (error) => Promise.reject(error),
);

api.interceptors.response.use(
  (response) => response,
  (error) => {
    if (error.response?.status === 401) {
      if (typeof window !== "undefined" && !PREVIEW_MODE) {
        localStorage.removeItem("vorqara_access_token");
        localStorage.removeItem("vorqara_active_org_id");
      }
    }

    return Promise.reject(error);
  },
);
