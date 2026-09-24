import { useState } from "react";
import {
  Check,
  Clipboard,
  MoreHorizontal,
  Plus,
  Power,
  Trash2,
} from "lucide-react";
import { Empty, Modal, PageHead } from "../components/UI";
import type { Project } from "../types";
import { useLocale } from "../i18n";
import { useData } from "../data/DataContext";
import { API_URL } from "../api/client";
export default function Projects() {
  const { dashboard } = useLocale();
  const {
    projects,
    loading,
    error: loadError,
    createProject,
    updateProject,
    deleteProject,
  } = useData();
  const [editing, setEditing] = useState<Project | null | undefined>(undefined);
  const [copied, setCopied] = useState("");
  const [error, setError] = useState<string>();
  const save = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const data = new FormData(e.currentTarget);
    const input = {
      name: String(data.get("name")),
      url: String(data.get("url")),
      language: data.get("language") as "en" | "pt",
      position: data.get("position") as Project["position"],
      color: String(data.get("color")),
      collectConsole: data.get("console") === "on",
      collectNetwork: data.get("network") === "on",
      active: editing?.active ?? true,
    };
    try {
      if (editing) await updateProject(editing.id, input);
      else await createProject(input);
      setEditing(undefined);
      setError(undefined);
    } catch (failure) {
      setError(
        failure instanceof Error ? failure.message : "Unable to save project.",
      );
    }
  };
  const toggle = async (p: Project) => {
    try {
      await updateProject(p.id, { active: !p.active });
    } catch (failure) {
      setError(
        failure instanceof Error
          ? failure.message
          : "Unable to update project.",
      );
    }
  };
  const remove = async (p: Project) => {
    if (confirm(`Delete ${p.name}? Its reports will also be deleted.`)) {
      try {
        await deleteProject(p.id);
      } catch (failure) {
        setError(
          failure instanceof Error
            ? failure.message
            : "Unable to delete project.",
        );
      }
    }
  };
  const copy = async (p: Project) => {
    await navigator.clipboard.writeText(
      `<script\n  src="${location.origin}/widget.js"\n  data-project="${p.publicKey}"\n  data-api-base="${API_URL}">\n</script>`,
    );
    setCopied(p.id);
    setTimeout(() => setCopied(""), 1600);
  };
  if (loading) return <div className="page">Loading projects...</div>;
  return (
    <div className="page">
      <PageHead
        eyebrow="PROJECTS"
        title={dashboard.projectsTitle}
        description={dashboard.projectsDescription}
        action={
          <button
            className="primary"
            type="button"
            onClick={() => setEditing(null)}
          >
            <Plus />
            {dashboard.newProject}
          </button>
        }
      />
      {(loadError || error) && <p role="alert">{loadError ?? error}</p>}
      {projects.length === 0 ? (
        <Empty
          title="No projects yet"
          body="Create your first project to get an installation key."
        />
      ) : (
        <div className="project-grid">
          {projects.map((p) => (
            <article className="project-card" key={p.id}>
              <div className="project-top">
                <span
                  className="project-avatar"
                  style={{ background: p.color }}
                >
                  {p.name.slice(0, 2).toUpperCase()}
                </span>
                <div>
                  <h3>{p.name}</h3>
                  <a href={p.url} target="_blank" rel="noreferrer">
                    {p.url.replace(/^https?:\/\//, "")}
                  </a>
                </div>
                <button
                  className="icon-btn"
                  type="button"
                  aria-label={`Edit ${p.name}`}
                  onClick={() => setEditing(p)}
                >
                  <MoreHorizontal />
                </button>
              </div>
              <div className="project-status">
                <span className={p.active ? "active-dot" : "inactive-dot"} />
                {p.active ? "Active" : "Paused"}
                <span>·</span>
                <span>{p.language === "en" ? "English" : "Português"}</span>
              </div>
              <code>{p.publicKey}</code>
              <div className="card-actions">
                <button type="button" className="ghost" onClick={() => copy(p)}>
                  {copied === p.id ? <Check /> : <Clipboard />}
                  {copied === p.id ? "Copied" : "Install code"}
                </button>
                <button
                  type="button"
                  className="icon-btn"
                  title={p.active ? "Pause" : "Activate"}
                  onClick={() => toggle(p)}
                >
                  <Power />
                </button>
                <button
                  type="button"
                  className="icon-btn danger"
                  title="Delete"
                  onClick={() => remove(p)}
                >
                  <Trash2 />
                </button>
              </div>
            </article>
          ))}
        </div>
      )}
      {editing !== undefined && (
        <Modal
          title={editing ? "Edit project" : "Create a project"}
          onClose={() => setEditing(undefined)}
        >
          <form className="form form-grid" onSubmit={save}>
            <label className="span-2">
              Project name
              <input
                name="name"
                defaultValue={editing?.name}
                required
                placeholder="Client website"
              />
            </label>
            <label className="span-2">
              Allowed URL
              <input
                name="url"
                defaultValue={editing?.url}
                required
                type="url"
                placeholder="https://example.com"
              />
            </label>
            <label>
              Widget language
              <select name="language" defaultValue={editing?.language ?? "en"}>
                <option value="en">English</option>
                <option value="pt">Português</option>
              </select>
            </label>
            <label>
              Button position
              <select
                name="position"
                defaultValue={editing?.position ?? "bottom-right"}
              >
                <option value="bottom-right">Bottom right</option>
                <option value="bottom-left">Bottom left</option>
              </select>
            </label>
            <label>
              Brand color
              <input
                name="color"
                type="color"
                defaultValue={editing?.color ?? "#7c5cff"}
              />
            </label>
            <div />
            <label className="check">
              <input
                name="console"
                type="checkbox"
                defaultChecked={editing?.collectConsole ?? true}
              />
              <span>Collect console errors</span>
            </label>
            <label className="check">
              <input
                name="network"
                type="checkbox"
                defaultChecked={editing?.collectNetwork ?? true}
              />
              <span>Collect failed requests</span>
            </label>
            <div className="modal-actions span-2">
              <button
                className="ghost"
                type="button"
                onClick={() => setEditing(undefined)}
              >
                Cancel
              </button>
              <button className="primary" type="submit">
                Save project
              </button>
            </div>
          </form>
        </Modal>
      )}
    </div>
  );
}
