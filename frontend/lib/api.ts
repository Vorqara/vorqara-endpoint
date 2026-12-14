import axios from "axios";

export * from "./types";

const API_BASE_URL =
  process.env.NEXT_PUBLIC_API_URL || "http://localhost:3000/api";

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
