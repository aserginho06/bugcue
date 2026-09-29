import { useEffect, useRef, useState } from "react";
import { Bug, Camera, Check, LoaderCircle, ShieldCheck } from "lucide-react";
import { useLocale } from "../i18n";
import {
  captureVisibleViewport,
  cropScreenshot,
  fullViewportCrop,
  moveCrop,
  prepareScreenshotBlob,
  resizeCrop,
  type CropHandle,
  type CropRect,
} from "../services/screenshot";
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
  const [captured, setCaptured] = useState<string>();
  const [crop, setCrop] = useState<CropRect>(fullViewportCrop);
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
      setCaptured(await captureVisibleViewport());
      setPreview(undefined);
      setCrop(fullViewportCrop());
      setPins([]);
    } catch {
      setCapture(false);
    } finally {
      setBusy(false);
    }
  };

  const confirmCrop = async () => {
    if (!captured) return;
    setBusy(true);
    try {
      setPreview(await cropScreenshot(captured, crop));
      setPins([]);
    } catch {
      setError("Screenshot selection could not be prepared.");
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
          if (preview) {
            screenshot = await blobToDataUrl(
              await prepareScreenshotBlob(preview, pins),
            );
          }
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
      setCaptured(undefined);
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
              {capture && !preview && !captured && (
                <button
                  className="ghost capture-button"
                  type="button"
                  disabled={busy}
                  onClick={takeScreenshot}
                >
                  <Camera size={16} /> {t.captureNow}
                </button>
              )}
              {captured && !preview && (
                <CropEditor
                  source={captured}
                  crop={crop}
                  onChange={setCrop}
                  onFull={() => setCrop(fullViewportCrop())}
                  onConfirm={() => void confirmCrop()}
                  onCancel={() => {
                    setCaptured(undefined);
                    setPins([]);
                  }}
                  busy={busy}
                />
              )}
              {preview && (
                <div>
                  <div className="annotation-head">
                    <small>{t.annotate}</small>
                    <button
                      className="ghost retake-button"
                      type="button"
                      onClick={() => void takeScreenshot()}
                    >
                      <Camera size={15} /> Retake screenshot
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

function CropEditor({
  source,
  crop,
  onChange,
  onFull,
  onConfirm,
  onCancel,
  busy,
}: {
  source: string;
  crop: CropRect;
  onChange: (crop: CropRect) => void;
  onFull: () => void;
  onConfirm: () => void;
  onCancel: () => void;
  busy: boolean;
}) {
  const area = useRef<HTMLDivElement>(null);
  const drag = useRef<{
    mode: "move" | CropHandle;
    x: number;
    y: number;
    initial: CropRect;
  }>();

  useEffect(() => {
    const move = (event: PointerEvent) => {
      if (!drag.current || !area.current) return;
      const bounds = area.current.getBoundingClientRect();
      const dx = (event.clientX - drag.current.x) / bounds.width;
      const dy = (event.clientY - drag.current.y) / bounds.height;
      onChange(
        drag.current.mode === "move"
          ? moveCrop(drag.current.initial, dx, dy)
          : resizeCrop(drag.current.initial, drag.current.mode, dx, dy),
      );
    };
    const stop = () => (drag.current = undefined);
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", stop);
    return () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", stop);
    };
  }, [onChange]);

  const begin = (mode: "move" | CropHandle, event: React.PointerEvent) => {
    event.preventDefault();
    event.stopPropagation();
    drag.current = {
      mode,
      x: event.clientX,
      y: event.clientY,
      initial: crop,
    };
  };

  return (
    <div className="crop-editor">
      <div className="annotation-head">
        <small>Select screenshot area</small>
        <span>Drag to move · corners resize</span>
      </div>
      <div className="crop-preview" ref={area}>
        <img src={source} alt="Captured visible viewport" />
        <div
          className="crop-selection"
          style={{
            left: `${crop.x * 100}%`,
            top: `${crop.y * 100}%`,
            width: `${crop.width * 100}%`,
            height: `${crop.height * 100}%`,
          }}
          onPointerDown={(event) => begin("move", event)}
        >
          {(["nw", "ne", "sw", "se"] as CropHandle[]).map((handle) => (
            <button
              key={handle}
              className={`crop-handle crop-${handle}`}
              type="button"
              aria-label={`Resize crop ${handle}`}
              onPointerDown={(event) => begin(handle, event)}
            />
          ))}
        </div>
      </div>
      <div className="crop-actions">
        <button className="ghost" type="button" onClick={onFull}>
          Use full visible area
        </button>
        <button className="ghost" type="button" onClick={onCancel}>
          Cancel
        </button>
        <button
          className="primary"
          type="button"
          disabled={busy}
          onClick={onConfirm}
        >
          Confirm selection
        </button>
      </div>
    </div>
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
