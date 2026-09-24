import {
  AlertTriangle,
  ArrowUpRight,
  Bug,
  CheckCircle2,
  Clock3,
  FolderKanban,
} from "lucide-react";
import { Link } from "react-router-dom";
import { Badge, PageHead } from "../components/UI";
import { useLocale } from "../i18n";
import { useData } from "../data/DataContext";
import { useAuth } from "../auth/AuthContext";
export default function Overview() {
  const { dashboard } = useLocale();
  const { user } = useAuth();
  const { reports, projects, loading, error } = useData();
  if (loading) return <div className="page">Loading workspace...</div>;
  if (error)
    return (
      <div className="page" role="alert">
        {error}
      </div>
    );
  const stats = [
    [dashboard.projectCount, projects.length, FolderKanban, "violet"],
    [
      dashboard.newReports,
      reports.filter((r) => r.status === "New").length,
      Bug,
      "blue",
    ],
    [
      dashboard.investigating,
      reports.filter((r) => r.status === "Investigating").length,
      Clock3,
      "yellow",
    ],
    [
      dashboard.resolved,
      reports.filter((r) => r.status === "Fixed" || r.status === "Closed")
        .length,
      CheckCircle2,
      "green",
    ],
  ] as const;
  const priorities = ["Critical", "High", "Medium", "Low"] as const;
  const displayName =
    user?.name.trim() || user?.email.split("@")[0] || "BugCue user";
  return (
    <div className="page">
      <PageHead
        eyebrow="WORKSPACE OVERVIEW"
        title={dashboard.greeting.replace("Alex", displayName)}
        description={dashboard.overviewDescription}
        action={
          <Link className="primary" to="/app/demo">
            {dashboard.testWidget} <ArrowUpRight size={17} />
          </Link>
        }
      />
      <div className="stats">
        {stats.map(([label, n, Icon, color]) => (
          <article key={label}>
            <span className={`stat-icon ${color}`}>
              <Icon />
            </span>
            <div>
              <p>{label}</p>
              <b>{n}</b>
            </div>
          </article>
        ))}
      </div>
      <div className="overview-grid">
        <section className="panel recent">
          <div className="panel-head">
            <div>
              <h2>{dashboard.recentReports}</h2>
              <p>{dashboard.recentDescription}</p>
            </div>
            <Link to="/app/reports">
              {dashboard.viewAll} <ArrowUpRight size={15} />
            </Link>
          </div>
          {reports.slice(0, 4).map((r) => (
            <Link to={`/app/reports/${r.id}`} className="activity" key={r.id}>
              <span className="activity-icon">
                <Bug />
              </span>
              <div>
                <b>{r.title}</b>
                <p>
                  {projects.find((p) => p.id === r.projectId)?.name} ·{" "}
                  {new Date(r.createdAt).toLocaleString(undefined, {
                    month: "short",
                    day: "numeric",
                    hour: "numeric",
                    minute: "2-digit",
                  })}
                </p>
              </div>
              <Badge value={r.priority} />
            </Link>
          ))}
        </section>
        <section className="panel">
          <div className="panel-head">
            <div>
              <h2>{dashboard.priorityBreakdown}</h2>
              <p>{dashboard.priorityDescription}</p>
            </div>
          </div>
          <div className="priority-bars">
            {priorities.map((p) => {
              const n = reports.filter(
                (r) => r.priority === p && r.status !== "Closed",
              ).length;
              return (
                <div key={p}>
                  <div>
                    <span>
                      <AlertTriangle size={15} />
                      {p}
                    </span>
                    <b>{n}</b>
                  </div>
                  <i>
                    <em
                      className={`fill-${p.toLowerCase()}`}
                      style={{
                        width: `${Math.max(8, (n / reports.length) * 100)}%`,
                      }}
                    />
                  </i>
                </div>
              );
            })}
          </div>
          <div className="health">
            <span className="health-dot" />
            <div>
              <b>{dashboard.healthy}</b>
              <p>{dashboard.healthyDescription}</p>
            </div>
          </div>
        </section>
      </div>
    </div>
  );
}
