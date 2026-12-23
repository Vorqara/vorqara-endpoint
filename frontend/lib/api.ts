import axios, { AxiosError, AxiosHeaders } from "axios";\nimport { previewDataForUrl } from "@/lib/preview/preview-data";

export * from "./types";

// Hosted previews must never send API requests to a developer's localhost.
// Set NEXT_PUBLIC_API_URL to the deployed API origin plus /api when available.
// Until then, use the same-origin /api path so the preview fails locally and
// predictably instead of targeting a machine that is not the user's browser.
const API_BASE_URL = process.env.NEXT_PUBLIC_API_URL?.trim() || "/api";

export const api = axios.create({
  baseURL: API_BASE_URL,
  headers: {
    "Content-Type": "application/json",
    Accept: "application/json",
  },
});

api.interceptors.request.use(
  (config) => {
    if (typeof window !== "undefined") {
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
      if (typeof window !== "undefined") {
        localStorage.removeItem("vorqara_access_token");
        localStorage.removeItem("vorqara_active_org_id");
      }
    }

    return Promise.reject(error);
  },
);
