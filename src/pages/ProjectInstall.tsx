import { useState } from "react";
import { ArrowLeft, Check, Clipboard, ExternalLink } from "lucide-react";
import { Link, Navigate, useParams } from "react-router-dom";
import { API_URL } from "../api/client";
import { PageHead } from "../components/UI";
import { useData } from "../data/DataContext";
import {
  externalTestPageUrl,
  installationSnippet,
  projectOrigin,
} from "../services/install";

export default function ProjectInstall() {
  const { id } = useParams();
  const { projects, loading, error } = useData();
  const [copied, setCopied] = useState(false);
  const project = projects.find((item) => item.id === id);

  if (loading) return <div className="page">Loading installation...</div>;
  if (error)
    return (
      <div className="page" role="alert">
        {error}
      </div>
    );
  if (!project) return <Navigate to="/app/projects" replace />;

  const origin = projectOrigin(project.url);
  const snippet = installationSnippet(
    project.publicKey,
    location.origin,
    API_URL,
  );
  const testUrl = externalTestPageUrl(
    project.url,
    project.publicKey,
    location.origin,
    API_URL,
  );
  const copy = async () => {
    await navigator.clipboard.writeText(snippet);
    setCopied(true);
    setTimeout(() => setCopied(false), 1600);
  };

  return (
    <div className="page">
      <Link className="back-link" to="/app/projects">
        <ArrowLeft size={16} /> Projects
      </Link>
      <PageHead
        eyebrow="INSTALL"
        title={`Install ${project.name}`}
        description="Add one script before </body> on your website."
      />
      <div className="install-grid">
        <section className="panel install-main">
          <div className="panel-head">
            <div>
              <h2>Installation code</h2>
              <p>
                Copy this exact snippet and paste it before the closing body
                tag.
              </p>
            </div>
            <button className="ghost" type="button" onClick={copy}>
              {copied ? <Check /> : <Clipboard />}
              {copied ? "Copied" : "Copy code"}
            </button>
          </div>
          <pre className="install-code">
            <code>{snippet}</code>
          </pre>
          <div className="install-origin">
            <b>Allowed origin</b>
            <code>{origin}</code>
            <p>
              This origin covers every path on the site, including{" "}
              <code>/</code>, <code>/login</code> and <code>/products/123</code>
              . Other origins are rejected.
            </p>
          </div>
        </section>
        <section className="panel">
          <div className="panel-head">
            <div>
              <h2>Quick setup</h2>
              <p>Six steps, then you are done.</p>
            </div>
          </div>
          <ol className="install-steps">
            <li>Create a project.</li>
            <li>Set the website domain.</li>
            <li>Copy the installation code.</li>
            <li>
              Paste it before <code>&lt;/body&gt;</code>.
            </li>
            <li>Open the website and submit a test report.</li>
            <li>Confirm the report appears in BugCue.</li>
          </ol>
        </section>
        <section className="panel install-test">
          <div>
            <h2>Test installation</h2>
            <p>
              {project.active
                ? "Open the repository test page on the allowed site and submit a report."
                : "Activate this project before testing the installation."}
            </p>
          </div>
          <a
            className="primary"
            href={testUrl}
            target="_blank"
            rel="noreferrer"
            aria-disabled={!project.active}
            onClick={(event) => !project.active && event.preventDefault()}
          >
            Open test page <ExternalLink size={17} />
          </a>
        </section>
      </div>
    </div>
  );
}
