import { useMemo, useState } from "react";
import { Search, SlidersHorizontal } from "lucide-react";
import { Link } from "react-router-dom";
import { Badge, Empty, PageHead } from "../components/UI";
import { useLocale } from "../i18n";
import { useData } from "../data/DataContext";
export default function Reports() {
  const { dashboard } = useLocale();
  const { reports, projects, loading, error } = useData();
  const [q, setQ] = useState("");
  const [project, setProject] = useState("all");
  const [status, setStatus] = useState("all");
  const [priority, setPriority] = useState("all");
  const filtered = useMemo(
    () =>
      reports.filter(
        (r) =>
          (!q ||
            `${r.title} ${r.id}`.toLowerCase().includes(q.toLowerCase())) &&
          (project === "all" || r.projectId === project) &&
          (status === "all" || r.status === status) &&
          (priority === "all" || r.priority === priority),
      ),
    [reports, q, project, status, priority],
  );
  if (loading) return <div className="page">Loading reports...</div>;
  if (error)
    return (
      <div className="page" role="alert">
        {error}
      </div>
    );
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
            placeholder={dashboard.searchReports}
            value={q}
            onChange={(e) => setQ(e.target.value)}
          />
        </label>
        <div className="filters">
          <SlidersHorizontal />
          <select
            aria-label="Filter by project"
            value={project}
            onChange={(e) => setProject(e.target.value)}
          >
            <option value="all">{dashboard.allProjects}</option>
            {projects.map((p) => (
              <option value={p.id} key={p.id}>
                {p.name}
              </option>
            ))}
          </select>
          <select
            aria-label="Filter by status"
            value={status}
            onChange={(e) => setStatus(e.target.value)}
          >
            <option value="all">{dashboard.allStatuses}</option>
            {["New", "Investigating", "Fixed", "Closed"].map((x) => (
              <option key={x}>{x}</option>
            ))}
          </select>
          <select
            aria-label="Filter by priority"
            value={priority}
            onChange={(e) => setPriority(e.target.value)}
          >
            <option value="all">{dashboard.allPriorities}</option>
            {["Low", "Medium", "High", "Critical"].map((x) => (
              <option key={x}>{x}</option>
            ))}
          </select>
        </div>
      </div>
      <section className="panel table-panel">
        {filtered.length === 0 ? (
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
            {filtered.map((r) => (
              <Link className="tr" to={`/app/reports/${r.id}`} key={r.id}>
                <span className="report-name">
                  <b>{r.title}</b>
                  <small>
                    {r.id} · {r.page}
                  </small>
                </span>
                <span>
                  {projects.find((p) => p.id === r.projectId)?.name ??
                    "Unknown"}
                </span>
                <span>
                  <Badge value={r.priority} />
                </span>
                <span>
                  <Badge value={r.status} />
                </span>
                <span>
                  {new Date(r.createdAt).toLocaleDateString(undefined, {
                    month: "short",
                    day: "numeric",
                  })}
                </span>
              </Link>
            ))}
          </div>
        )}
      </section>
      <p className="result-count">
        Showing {filtered.length} of {reports.length} reports
      </p>
    </div>
  );
}
