import type { Priority, Project, Report, Status, User } from "../types";
import { apiBlob, apiRequest } from "./client";

export type ProjectInput = Pick<
  Project,
  | "name"
  | "url"
  | "language"
  | "position"
  | "color"
  | "collectConsole"
  | "collectNetwork"
  | "active"
>;

export const api = {
  public: {
    report: (input: {
      projectKey: string;
      title: string;
      description: string;
      priority: Priority;
      screenshot?: string;
      page: string;
      browser: string;
      os: string;
      resolution: string;
      consoleErrors: string[];
      failedRequests: string[];
    }) =>
      apiRequest<{ report: Report }>("/api/public/reports", {
        method: "POST",
        body: JSON.stringify(input),
      }),
  },
  auth: {
    me: () => apiRequest<{ user: User }>("/api/auth/me"),
    register: (input: { name: string; email: string; password: string }) =>
      apiRequest<{ user: User }>("/api/auth/register", {
        method: "POST",
        body: JSON.stringify(input),
      }),
    login: (input: { email: string; password: string }) =>
      apiRequest<{ user: User }>("/api/auth/login", {
        method: "POST",
        body: JSON.stringify(input),
      }),
    logout: () => apiRequest<void>("/api/auth/logout", { method: "POST" }),
    requestRecovery: (email: string) =>
      apiRequest<{ message: string }>("/api/auth/recovery/request", {
        method: "POST",
        body: JSON.stringify({ email }),
      }),
    resetPassword: (input: { email: string; code: string; password: string }) =>
      apiRequest<{ message: string }>("/api/auth/recovery/reset", {
        method: "POST",
        body: JSON.stringify(input),
      }),
  },
  account: {
    requestVerification: () =>
      apiRequest<{ message: string }>(
        "/api/account/email-verification/request",
        { method: "POST" },
      ),
    confirmVerification: (code: string) =>
      apiRequest<{ user: User }>("/api/account/email-verification/confirm", {
        method: "POST",
        body: JSON.stringify({ code }),
      }),
  },
  projects: {
    list: () => apiRequest<{ projects: Project[] }>("/api/projects"),
    create: (input: ProjectInput) =>
      apiRequest<{ project: Project }>("/api/projects", {
        method: "POST",
        body: JSON.stringify(input),
      }),
    update: (id: string, input: Partial<ProjectInput>) =>
      apiRequest<{ project: Project }>(`/api/projects/${id}`, {
        method: "PATCH",
        body: JSON.stringify(input),
      }),
    remove: (id: string) =>
      apiRequest<void>(`/api/projects/${id}`, { method: "DELETE" }),
  },
  reports: {
    list: () => apiRequest<{ reports: Report[] }>("/api/reports"),
    get: (id: string) => apiRequest<{ report: Report }>(`/api/reports/${id}`),
    update: (id: string, input: { status?: Status; priority?: Priority }) =>
      apiRequest<{ report: Report }>(`/api/reports/${id}`, {
        method: "PATCH",
        body: JSON.stringify(input),
      }),
    remove: (id: string) =>
      apiRequest<void>(`/api/reports/${id}`, { method: "DELETE" }),
    comment: (id: string, text: string) =>
      apiRequest<{ comment: Report["comments"][number] }>(
        `/api/reports/${id}/comments`,
        { method: "POST", body: JSON.stringify({ text }) },
      ),
    screenshot: (id: string) => apiBlob(`/api/reports/${id}/screenshot`),
  },
};
