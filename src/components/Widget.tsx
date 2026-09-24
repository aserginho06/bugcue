import { useEffect, useRef, useState } from "react";
import { Bug, Camera, Check, LoaderCircle, ShieldCheck, X } from "lucide-react";
import html2canvas from "html2canvas";
import { useLocale } from "../i18n";
import { prepareScreenshotBlob } from "../services/screenshot";
import {
  startTechnicalTelemetry,
  type TechnicalTelemetry,
} from "../services/telemetry";
import type { AnnotationPin, Priority, Project } from "../types";
import { Modal } from "./UI";
import { api } from "../api";

type WidgetProps = {
  project: Project;
  demoMode?: boolean;
  onReportSubmitted?: () => Promise<void>;
};

function platform() {
  const userAgent = navigator.userAgent;
  const browser = userAgent.includes("Firefox")
    ? "Firefox"
    : userAgent.includes("Edg")
      ? "Edge"
      : userAgent.includes("Chrome")
        ? "Chrome"
        : userAgent.includes("Safari")
          ? "Safari"
          : "Unknown";
  const os = userAgent.includes("Windows")
    ? "Windows"
    : userAgent.includes("Mac")
      ? "macOS"
      : userAgent.includes("Android")
        ? "Android"
        : userAgent.includes("iPhone") || userAgent.includes("iPad")
          ? "iOS"
          : "Unknown";
  return { browser, os };
}

async function captureVisiblePage(): Promise<string> {
  const canvas = await html2canvas(document.body, {
    useCORS: true,
    ignoreElements: (element) =>
      element.matches(
        'input[type="password"],[data-bugcue-private],.modal-backdrop,.widget-launcher',
      ),
  });
  return canvas.toDataURL("image/jpeg", 0.68);
}

export default function Widget({
  project,
  demoMode = false,
  onReportSubmitted,
}: WidgetProps) {
  const { t } = useLocale(project.language);
  const projectActive = project.active;
  const collectConsole = project.collectConsole;
  const collectNetwork = project.collectNetwork;
  const telemetry = useRef<TechnicalTelemetry>();
  const [open, setOpen] = useState(false);
  const [sent, setSent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [priority, setPriority] = useState<Priority>("Medium");
  const [capture, setCapture] = useState(true);
  const [preview, setPreview] = useState<string>();
  const [pins, setPins] = useState<AnnotationPin[]>([]);
  const [error, setError] = useState<string>();

  useEffect(() => {
    if (!projectActive) return;
    telemetry.current = startTechnicalTelemetry({
      collectConsole,
      collectNetwork,
    });
    return () => telemetry.current?.stop();
  }, [projectActive, collectConsole, collectNetwork]);

  if (!project.active) return null;
  if (!demoMode && new URL(project.url).origin !== location.origin) return null;

  const takeScreenshot = async () => {
    setBusy(true);
    setError(undefined);
    try {
      setPreview(await captureVisiblePage());
      setPins([]);
    } catch {
      setCapture(false);
    } finally {
      setBusy(false);
    }
  };

  const addPin = (event: React.MouseEvent<HTMLDivElement>) => {
    const bounds = event.currentTarget.getBoundingClientRect();
    setPins((current) => [
      ...current,
      {
        x: (event.clientX - bounds.left) / bounds.width,
        y: (event.clientY - bounds.top) / bounds.height,
      },
    ]);
  };

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    setBusy(true);
    try {
      let screenshot: string | undefined;
      if (capture) {
        try {
          const source = preview ?? (await captureVisiblePage());
          screenshot = await blobToDataUrl(
            await prepareScreenshotBlob(source, pins),
          );
        } catch {
          screenshot = undefined;
        }
      }
      const tech = platform();
      await api.public.report({
        projectKey: project.publicKey,
        title,
        description,
        screenshot,
        page: location.href,
        browser: tech.browser,
        os: tech.os,
        resolution: `${innerWidth} × ${innerHeight}`,
        priority,
        consoleErrors: project.collectConsole
          ? [...(telemetry.current?.consoleErrors ?? [])]
          : [],
        failedRequests: project.collectNetwork
          ? [...(telemetry.current?.failedRequests ?? [])]
          : [],
      });
      await onReportSubmitted?.();
      setSent(true);
    } catch (failure) {
      setError(
        failure instanceof Error
          ? failure.message
          : "Bug reporting is unavailable right now.",
      );
    } finally {
      setBusy(false);
    }
  };

  const close = () => {
    setOpen(false);
    window.setTimeout(() => {
      setSent(false);
      setTitle("");
      setDescription("");
      setPreview(undefined);
      setPins([]);
    }, 200);
  };

  return (
    <>
      <button
        className={`widget-launcher widget-${project.position}`}
        style={{ backgroundColor: project.color }}
        type="button"
        onClick={() => setOpen(true)}
      >
        <Bug size={19} />
        <span>{t.report}</span>
      </button>
      {open && (
        <Modal title={sent ? t.received : t.widgetTitle} onClose={close}>
          {sent ? (
            <div className="success-state">
              <span style={{ color: project.color }}>
                <Check />
              </span>
              <h3>{t.thanks}</h3>
              <p>{t.saved}</p>
              <button className="primary" type="button" onClick={close}>
                {t.done}
              </button>
            </div>
          ) : (
            <form onSubmit={submit} className="form">
              <label>
                {t.title}
                <input
                  required
                  minLength={3}
                  value={title}
                  onChange={(event) => setTitle(event.target.value)}
                  placeholder={t.titlePlaceholder}
                />
              </label>
              <label>
                {t.description}
                <textarea
                  required
                  minLength={8}
                  rows={4}
                  value={description}
                  onChange={(event) => setDescription(event.target.value)}
                  placeholder={t.descriptionPlaceholder}
                />
              </label>
              <label>
                {t.impact}
                <select
                  value={priority}
                  onChange={(event) =>
                    setPriority(event.target.value as Priority)
                  }
                >
                  <option>Low</option>
                  <option>Medium</option>
                  <option>High</option>
                  <option>Critical</option>
                </select>
              </label>
              <label className="check">
                <input
                  type="checkbox"
                  checked={capture}
                  onChange={(event) => setCapture(event.target.checked)}
                />
                <Camera size={17} />
                <span>{t.capture}</span>
              </label>
              {capture && !preview && (
                <button
                  className="ghost capture-button"
                  type="button"
                  disabled={busy}
                  onClick={takeScreenshot}
                >
                  <Camera size={16} /> {t.captureNow}
                </button>
              )}
              {preview && (
                <div>
                  <div className="annotation-head">
                    <small>{t.annotate}</small>
                    <button
                      className="icon-btn"
                      type="button"
                      aria-label={t.removeScreenshot}
                      onClick={() => setPreview(undefined)}
                    >
                      <X size={15} />
                    </button>
                  </div>
                  <div className="annotation-preview" onClick={addPin}>
                    <img src={preview} alt={t.screenshotPreview} />
                    {pins.map((pin, index) => (
                      <span
                        key={`${pin.x}-${pin.y}`}
                        style={{
                          left: `${pin.x * 100}%`,
                          top: `${pin.y * 100}%`,
                        }}
                      >
                        {index + 1}
                      </span>
                    ))}
                  </div>
                </div>
              )}
              <div className="privacy">
                <ShieldCheck size={18} />
                <p>{t.privacy}</p>
              </div>
              {error && <p role="alert">{error}</p>}
              <div className="modal-actions">
                <button className="ghost" type="button" onClick={close}>
                  {t.cancel}
                </button>
                <button className="primary" type="submit" disabled={busy}>
                  {busy && <LoaderCircle className="spin" size={18} />}
                  {t.send}
                </button>
              </div>
            </form>
          )}
        </Modal>
      )}
    </>
  );
}

function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });
}
