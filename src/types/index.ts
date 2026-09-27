export type Status = "New" | "Investigating" | "Fixed" | "Closed";
export type Priority = "Low" | "Medium" | "High" | "Critical";
export type Language = "en" | "pt";
export type WidgetPosition = "bottom-right" | "bottom-left";

export type User = {
  id: string;
  name: string;
  email: string;
  emailVerifiedAt?: string | null;
  createdAt: string;
};

export type Project = {
  id: string;
  name: string;
  url: string;
  publicKey: string;
  language: Language;
  position: WidgetPosition;
  color: string;
  collectConsole: boolean;
  collectNetwork: boolean;
  active: boolean;
  createdAt: string;
};

export type Comment = {
  id: string;
  reportId?: string;
  userId?: string;
  text: string;
  createdAt: string;
};

export type Report = {
  id: string;
  projectId: string;
  title: string;
  description: string;
  screenshotId?: string;
  page: string;
  browser: string;
  os: string;
  resolution: string;
  createdAt: string;
  priority: Priority;
  status: Status;
  consoleErrors: string[];
  failedRequests: string[];
  comments: Comment[];
};

export type ReportSummary = {
  total: number;
  active: number;
  new: number;
  investigating: number;
  resolved: number;
  activeByPriority: Record<Priority, number>;
};

export type LegacyReport = Report & { screenshot?: string };
export type Settings = { language: Language };
export type AnnotationPin = { x: number; y: number };
