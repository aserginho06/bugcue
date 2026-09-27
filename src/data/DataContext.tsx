import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from "react";
import { api, type ProjectInput } from "../api";
import type {
  Priority,
  Project,
  Report,
  ReportSummary,
  Status,
} from "../types";

type DataValue = {
  projects: Project[];
  reports: Report[];
  reportSummary: ReportSummary;
  loading: boolean;
  error?: string;
  refresh: () => Promise<void>;
  createProject: (input: ProjectInput) => Promise<Project>;
  updateProject: (id: string, input: Partial<ProjectInput>) => Promise<Project>;
  deleteProject: (id: string) => Promise<void>;
  updateReport: (
    id: string,
    input: { status?: Status; priority?: Priority },
  ) => Promise<Report>;
  deleteReport: (id: string) => Promise<void>;
};

const DataContext = createContext<DataValue | undefined>(undefined);

const normalizeReport = (report: Report): Report => ({
  ...report,
  comments: report.comments ?? [],
});
const emptySummary: ReportSummary = {
  total: 0,
  active: 0,
  new: 0,
  investigating: 0,
  resolved: 0,
  activeByPriority: { Low: 0, Medium: 0, High: 0, Critical: 0 },
};

export function DataProvider({ children }: { children: React.ReactNode }) {
  const [projects, setProjects] = useState<Project[]>([]);
  const [reports, setReports] = useState<Report[]>([]);
  const [reportSummary, setReportSummary] = useState(emptySummary);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string>();

  const refresh = useCallback(async () => {
    setError(undefined);
    try {
      const [projectData, reportData] = await Promise.all([
        api.projects.list(),
        api.reports.list({ limit: 4, sort: "newest" }),
      ]);
      setProjects(projectData.projects);
      setReports(reportData.reports.map(normalizeReport));
      setReportSummary(reportData.summary);
    } catch (failure) {
      setError(
        failure instanceof Error ? failure.message : "Unable to load data.",
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void Promise.resolve().then(refresh);
  }, [refresh]);

  useEffect(() => {
    const refreshOnFocus = () => void refresh();
    const refreshWhenVisible = () => {
      if (document.visibilityState === "visible") void refresh();
    };
    window.addEventListener("focus", refreshOnFocus);
    document.addEventListener("visibilitychange", refreshWhenVisible);
    return () => {
      window.removeEventListener("focus", refreshOnFocus);
      document.removeEventListener("visibilitychange", refreshWhenVisible);
    };
  }, [refresh]);

  const value = useMemo<DataValue>(
    () => ({
      projects,
      reports,
      reportSummary,
      loading,
      error,
      refresh,
      createProject: async (input) => {
        const { project } = await api.projects.create(input);
        setProjects((current) => [project, ...current]);
        return project;
      },
      updateProject: async (id, input) => {
        const { project } = await api.projects.update(id, input);
        setProjects((current) =>
          current.map((item) => (item.id === id ? project : item)),
        );
        return project;
      },
      deleteProject: async (id) => {
        await api.projects.remove(id);
        setProjects((current) => current.filter((item) => item.id !== id));
        setReports((current) =>
          current.filter((item) => item.projectId !== id),
        );
      },
      updateReport: async (id, input) => {
        const { report } = await api.reports.update(id, input);
        const normalized = normalizeReport(report);
        setReports((current) =>
          current.map((item) =>
            item.id === id ? { ...item, ...normalized } : item,
          ),
        );
        await refresh();
        return normalized;
      },
      deleteReport: async (id) => {
        await api.reports.remove(id);
        setReports((current) => current.filter((item) => item.id !== id));
        await refresh();
      },
    }),
    [error, loading, projects, refresh, reportSummary, reports],
  );

  return <DataContext.Provider value={value}>{children}</DataContext.Provider>;
}

export function useData() {
  const value = useContext(DataContext);
  if (!value) throw new Error("useData must be used inside DataProvider.");
  return value;
}
