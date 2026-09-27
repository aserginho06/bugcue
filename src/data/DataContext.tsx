import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from "react";
import { api, type ProjectInput } from "../api";
import type { Priority, Project, Report, Status } from "../types";

type DataValue = {
  projects: Project[];
  reports: Report[];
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

export function DataProvider({ children }: { children: React.ReactNode }) {
  const [projects, setProjects] = useState<Project[]>([]);
  const [reports, setReports] = useState<Report[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string>();

  const refresh = useCallback(async () => {
    setError(undefined);
    try {
      const [projectData, reportData] = await Promise.all([
        api.projects.list(),
        api.reports.list(),
      ]);
      setProjects(projectData.projects);
      setReports(reportData.reports.map(normalizeReport));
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
        return normalized;
      },
      deleteReport: async (id) => {
        await api.reports.remove(id);
        setReports((current) => current.filter((item) => item.id !== id));
      },
    }),
    [error, loading, projects, refresh, reports],
  );

  return <DataContext.Provider value={value}>{children}</DataContext.Provider>;
}

export function useData() {
  const value = useContext(DataContext);
  if (!value) throw new Error("useData must be used inside DataProvider.");
  return value;
}
