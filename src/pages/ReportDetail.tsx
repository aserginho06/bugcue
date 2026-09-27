import { useEffect, useState } from "react";
import {
  ArrowLeft,
  Calendar,
  ExternalLink,
  Globe2,
  Monitor,
  Plus,
  Terminal,
  Trash2,
  WifiOff,
} from "lucide-react";
import { Link, useLocation, useNavigate, useParams } from "react-router-dom";
import { api } from "../api";
import { useAuth } from "../auth/AuthContext";
import { Badge } from "../components/UI";
import { useData } from "../data/DataContext";
import type { Priority, Report, Status } from "../types";

export default function ReportDetail() {
  const { id = "" } = useParams();
  const navigate = useNavigate();
  const location = useLocation();
  const { user } = useAuth();
  const { projects, updateReport, deleteReport } = useData();
  const [report, setReport] = useState<Report>();
  const [screenshot, setScreenshot] = useState<string>();
  const [comment, setComment] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string>();
  const reportSearch =
    (location.state as { reportSearch?: string } | null)?.reportSearch ?? "";
  const reportListUrl = `/app/reports${reportSearch ? `?${reportSearch}` : ""}`;

  useEffect(() => {
    void api.reports
      .get(id)
      .then((response) => setReport(response.report))
      .catch((failure: unknown) =>
        setError(
          failure instanceof Error ? failure.message : "Unable to load report.",
        ),
      )
      .finally(() => setLoading(false));
  }, [id]);

  useEffect(() => {
    let objectUrl: string | undefined;
    if (report?.screenshotId) {
      void api.reports.screenshot(report.id).then((blob) => {
        objectUrl = URL.createObjectURL(blob);
        setScreenshot(objectUrl);
      });
    }
    return () => {
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [report?.id, report?.screenshotId]);

  if (loading) return <div className="page">Loading report...</div>;
  if (error || !report)
    return (
      <div className="page">
        <Link to={reportListUrl}>← Reports</Link>
        <h1>{error ?? "Report not found"}</h1>
      </div>
    );

  const project = projects.find((item) => item.id === report.projectId);
  const update = async (patch: { status?: Status; priority?: Priority }) => {
    try {
      const updated = await updateReport(report.id, patch);
      setReport((current) =>
        current
          ? { ...current, ...updated, comments: current.comments }
          : current,
      );
    } catch (failure) {
      setError(
        failure instanceof Error ? failure.message : "Unable to update report.",
      );
    }
  };
  const add = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!comment.trim()) return;
    try {
      const response = await api.reports.comment(report.id, comment.trim());
      setReport((current) =>
        current
          ? { ...current, comments: [...current.comments, response.comment] }
          : current,
      );
      setComment("");
    } catch (failure) {
      setError(
        failure instanceof Error ? failure.message : "Unable to add comment.",
      );
    }
  };
  const remove = async () => {
    if (!confirm(`Delete report ${report.id}? This cannot be undone.`)) return;
    try {
      await deleteReport(report.id);
      navigate(reportListUrl);
    } catch (failure) {
      setError(
        failure instanceof Error ? failure.message : "Unable to delete report.",
      );
    }
  };

  return (
    <div className="page detail-page">
      <Link className="back-link" to={reportListUrl}>
        <ArrowLeft /> Back to reports
      </Link>
      {error && <p role="alert">{error}</p>}
      <div className="detail-head">
        <div>
          <div className="detail-kicker">
            <span>{report.id}</span>
            <Badge value={report.status} />
            <Badge value={report.priority} />
          </div>
          <h1>{report.title}</h1>
          <p>Reported on {project?.name ?? "Unknown project"}</p>
        </div>
        <button
          type="button"
          className="ghost danger-text"
          onClick={() => void remove()}
        >
          <Trash2 /> Delete
        </button>
      </div>
      <div className="detail-layout">
        <main>
          <section className="panel detail-section">
            <h2>Description</h2>
            <p className="description">{report.description}</p>
          </section>
          <section className="panel detail-section">
            <h2>Screenshot</h2>
            {screenshot ? (
              <img
                className="screenshot"
                src={screenshot}
                alt="Page captured with report"
              />
            ) : (
              <p className="muted">No screenshot was attached.</p>
            )}
          </section>
          <section className="panel detail-section">
            <h2>Technical context</h2>
            <div className="tech-grid">
              <div>
                <Globe2 />
                <span>Page URL</span>
                <a
                  href={safePageUrl(report.page)}
                  target="_blank"
                  rel="noreferrer"
                >
                  {safePageUrl(report.page)}
                  <ExternalLink />
                </a>
              </div>
              <div>
                <Monitor />
                <span>Browser</span>
                <b>{report.browser}</b>
              </div>
              <div>
                <Monitor />
                <span>Operating system</span>
                <b>{report.os}</b>
              </div>
              <div>
                <Monitor />
                <span>Viewport</span>
                <b>{report.resolution}</b>
              </div>
              <div>
                <Calendar />
                <span>Reported at</span>
                <b>{new Date(report.createdAt).toLocaleString()}</b>
              </div>
            </div>
          </section>
          <section className="panel detail-section">
            <h2>
              <Terminal />
              Console errors <small>{report.consoleErrors.length}</small>
            </h2>
            {report.consoleErrors.length ? (
              report.consoleErrors.map((value) => (
                <code className="error-block" key={value}>
                  {value}
                </code>
              ))
            ) : (
              <p className="muted">No console errors were captured.</p>
            )}
            <h2 className="subhead">
              <WifiOff />
              Failed requests <small>{report.failedRequests.length}</small>
            </h2>
            {report.failedRequests.length ? (
              report.failedRequests.map((value) => (
                <code className="error-block" key={value}>
                  {value}
                </code>
              ))
            ) : (
              <p className="muted">No failed requests were captured.</p>
            )}
          </section>
          <section className="panel detail-section">
            <h2>
              Internal comments <small>{report.comments.length}</small>
            </h2>
            {report.comments.map((item) => (
              <div className="comment" key={item.id}>
                <span>{user?.name.slice(0, 1).toUpperCase()}</span>
                <div>
                  <b>{user?.name}</b>
                  <small>{new Date(item.createdAt).toLocaleString()}</small>
                  <p>{item.text}</p>
                </div>
              </div>
            ))}
            <form
              className="comment-form"
              onSubmit={(event) => void add(event)}
            >
              <label>
                <span className="sr-only">Add internal comment</span>
                <textarea
                  rows={3}
                  value={comment}
                  onChange={(event) => setComment(event.target.value)}
                  placeholder="Add a private note for your team..."
                />
              </label>
              <button className="primary" type="submit">
                <Plus />
                Add comment
              </button>
            </form>
          </section>
        </main>
        <aside className="detail-side panel">
          <h3>Manage report</h3>
          <label>
            Status
            <select
              value={report.status}
              onChange={(event) =>
                void update({ status: event.target.value as Status })
              }
            >
              {statuses.map((value) => (
                <option key={value}>{value}</option>
              ))}
            </select>
          </label>
          <label>
            Priority
            <select
              value={report.priority}
              onChange={(event) =>
                void update({ priority: event.target.value as Priority })
              }
            >
              {priorities.map((value) => (
                <option key={value}>{value}</option>
              ))}
            </select>
          </label>
          <div className="side-meta">
            <span>Project</span>
            <b>{project?.name}</b>
            <span>Public key</span>
            <code>{project?.publicKey}</code>
          </div>
        </aside>
      </div>
    </div>
  );
}

const statuses: Status[] = ["New", "Investigating", "Fixed", "Closed"];
const priorities: Priority[] = ["Low", "Medium", "High", "Critical"];

function safePageUrl(value: string) {
  try {
    const url = new URL(value);
    return `${url.origin}${url.pathname}`;
  } catch {
    return value.split("?", 1)[0];
  }
}
