import { useCallback, useEffect, useRef, useState } from "react";
import { Search, SlidersHorizontal } from "lucide-react";
import { Link, useSearchParams } from "react-router-dom";
import { api, type ReportListQuery } from "../api";
import { Badge, Empty, PageHead } from "../components/UI";
import { useData } from "../data/DataContext";
import { useLocale } from "../i18n";
import { mergeReports } from "../services/reportList";
import type { Priority, Report, Status } from "../types";

const pageSize = 20;

function withoutQuery(value: string) {
  try {
    const url = new URL(value);
    return `${url.origin}${url.pathname}`;
  } catch {
    return value.split("?", 1)[0];
  }
}

export default function Reports() {
  const { dashboard } = useLocale();
  const {
    projects,
    loading: workspaceLoading,
    error: workspaceError,
  } = useData();
  const [parameters, setParameters] = useSearchParams();
  const [reports, setReports] = useState<Report[]>([]);
  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(0);
  const [hasMore, setHasMore] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string>();
  const requestSequence = useRef(0);
  const parameterString = parameters.toString();

  const buildQuery = useCallback(
    (targetPage: number, limit = pageSize): ReportListQuery => {
      const period = parameters.get("period") ?? "all";
      const from =
        period === "all"
          ? undefined
          : new Date(
              Date.now() - Number(period) * 24 * 60 * 60 * 1000,
            ).toISOString();
      return {
        projectId: parameters.get("project") || undefined,
        status: (parameters.get("status") as Status | null) || undefined,
        priority: (parameters.get("priority") as Priority | null) || undefined,
        search: parameters.get("search") || undefined,
        sort:
          (parameters.get("sort") as ReportListQuery["sort"] | null) ??
          "newest",
        from,
        page: targetPage,
        limit,
      };
    },
    [parameters],
  );

  const load = useCallback(
    async (targetPage: number, append: boolean, limit = pageSize) => {
      const requestId = ++requestSequence.current;
      setLoading(true);
      setError(undefined);
      try {
        const response = await api.reports.list(buildQuery(targetPage, limit));
        if (requestId !== requestSequence.current) return;
        setReports((current) =>
          append ? mergeReports(current, response.reports) : response.reports,
        );
        setPage(response.pagination.page);
        setTotal(response.pagination.total);
        setHasMore(response.pagination.hasMore);
      } catch (failure) {
        if (requestId !== requestSequence.current) return;
        setError(
          failure instanceof Error
            ? failure.message
            : "Unable to load reports.",
        );
      } finally {
        if (requestId === requestSequence.current) setLoading(false);
      }
    },
    [buildQuery],
  );

  useEffect(() => {
    void Promise.resolve().then(() => load(1, false));
  }, [load]);

  useEffect(() => {
    const refresh = () =>
      void load(1, false, Math.min(50, Math.max(pageSize, reports.length)));
    window.addEventListener("focus", refresh);
    return () => window.removeEventListener("focus", refresh);
  }, [load, reports.length]);

  const setFilter = (name: string, value: string) => {
    setParameters(
      (current) => {
        const next = new URLSearchParams(current);
        if (!value || value === "all") next.delete(name);
        else next.set(name, value);
        return next;
      },
      { replace: true },
    );
  };

  if (workspaceLoading) return <div className="page">Loading reports...</div>;
  const visibleError = workspaceError ?? error;
  return (
    <div className="page">
      <PageHead
        eyebrow="REPORTS"
        title={dashboard.reportsTitle}
        description={dashboard.reportsDescription}
      />
      <div className="filterbar">
        <label className="search">
          <Search />
          <span className="sr-only">Search reports</span>
          <input
            placeholder="Search title, description or page URL"
            value={parameters.get("search") ?? ""}
            onChange={(event) => setFilter("search", event.target.value)}
          />
        </label>
        <div className="filters">
          <SlidersHorizontal />
          <select
            aria-label="Filter by project"
            value={parameters.get("project") ?? "all"}
            onChange={(event) => setFilter("project", event.target.value)}
          >
            <option value="all">{dashboard.allProjects}</option>
            {projects.map((project) => (
              <option value={project.id} key={project.id}>
                {project.name}
              </option>
            ))}
          </select>
          <select
            aria-label="Filter by status"
            value={parameters.get("status") ?? "all"}
            onChange={(event) => setFilter("status", event.target.value)}
          >
            <option value="all">{dashboard.allStatuses}</option>
            {(["New", "Investigating", "Fixed", "Closed"] as Status[]).map(
              (value) => (
                <option key={value}>{value}</option>
              ),
            )}
          </select>
          <select
            aria-label="Filter by priority"
            value={parameters.get("priority") ?? "all"}
            onChange={(event) => setFilter("priority", event.target.value)}
          >
            <option value="all">{dashboard.allPriorities}</option>
            {(["Low", "Medium", "High", "Critical"] as Priority[]).map(
              (value) => (
                <option key={value}>{value}</option>
              ),
            )}
          </select>
          <select
            aria-label="Filter by period"
            value={parameters.get("period") ?? "all"}
            onChange={(event) => setFilter("period", event.target.value)}
          >
            <option value="all">Any time</option>
            <option value="7">Last 7 days</option>
            <option value="30">Last 30 days</option>
            <option value="90">Last 90 days</option>
          </select>
          <select
            aria-label="Sort reports"
            value={parameters.get("sort") ?? "newest"}
            onChange={(event) => setFilter("sort", event.target.value)}
          >
            <option value="newest">Newest first</option>
            <option value="oldest">Oldest first</option>
            <option value="priority">Highest priority first</option>
          </select>
        </div>
      </div>
      {visibleError && <p role="alert">{visibleError}</p>}
      <section className="panel table-panel">
        {!loading && reports.length === 0 ? (
          <Empty
            title={dashboard.noMatchingReports}
            body={dashboard.clearFilters}
          />
        ) : (
          <div className="report-table">
            <div className="tr th">
              <span>Report</span>
              <span>Project</span>
              <span>Priority</span>
              <span>Status</span>
              <span>Created</span>
            </div>
            {reports.map((report) => (
              <Link
                className="tr"
                to={`/app/reports/${report.id}`}
                state={{ reportSearch: parameterString }}
                key={report.id}
              >
                <span className="report-name">
                  <b>{report.title}</b>
                  <small>
                    {report.id} · {withoutQuery(report.page)}
                  </small>
                </span>
                <span>
                  {projects.find((p) => p.id === report.projectId)?.name ??
                    "Unknown"}
                </span>
                <span>
                  <Badge value={report.priority} />
                </span>
                <span>
                  <Badge value={report.status} />
                </span>
                <span>
                  {new Date(report.createdAt).toLocaleString(undefined, {
                    month: "short",
                    day: "numeric",
                    hour: "numeric",
                    minute: "2-digit",
                  })}
                </span>
              </Link>
            ))}
          </div>
        )}
      </section>
      <div className="report-results">
        <p className="result-count">
          Showing {reports.length} of {total} reports
        </p>
        {hasMore && (
          <button
            className="ghost"
            type="button"
            disabled={loading}
            onClick={() => void load(page + 1, true)}
          >
            {loading ? "Loading..." : "Load more"}
          </button>
        )}
      </div>
    </div>
  );
}
