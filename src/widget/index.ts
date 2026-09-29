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
import type {
  AnnotationPin,
  Language,
  Priority,
  WidgetPosition,
} from "../types";

type PublicProject = {
  id: string;
  publicKey: string;
  url: string;
  language: Language;
  position: WidgetPosition;
  color: string;
  collectConsole: boolean;
  collectNetwork: boolean;
  active: boolean;
};

type WidgetController = { destroy: () => void };

const safeColor = "#7c5cff";
const hexColor = /^#[0-9a-fA-F]{6}$/;

declare global {
  interface Window {
    BugCue?: WidgetController;
  }
}

const copy = {
  en: {
    launcher: "Report a problem",
    heading: "Tell us what went wrong",
    title: "Short title",
    description: "What happened?",
    impact: "Impact",
    capture: "Include a screenshot",
    captureNow: "Capture visible page",
    annotate: "Click the screenshot to mark the problem",
    selectArea: "Select screenshot area",
    cropHelp: "Drag to move · corners resize",
    fullArea: "Use full visible area",
    confirmSelection: "Confirm selection",
    retake: "Retake screenshot",
    privacy:
      "We send the page URL, browser, operating system and screen size. Passwords and private fields are always hidden.",
    cancel: "Cancel",
    send: "Send report",
    sent: "Report sent. Thank you!",
    close: "Close",
    unavailable: "Bug reporting is unavailable right now.",
  },
  pt: {
    launcher: "Relatar um problema",
    heading: "Conte o que deu errado",
    title: "Título curto",
    description: "O que aconteceu?",
    impact: "Impacto",
    capture: "Incluir captura de tela",
    captureNow: "Capturar página visível",
    annotate: "Clique na captura para marcar o problema",
    selectArea: "Selecione a área da captura",
    cropHelp: "Arraste para mover · cantos redimensionam",
    fullArea: "Usar toda a área visível",
    confirmSelection: "Confirmar seleção",
    retake: "Capturar novamente",
    privacy:
      "Enviamos a URL, navegador, sistema operacional e tamanho da tela. Senhas e campos privados são sempre ocultos.",
    cancel: "Cancelar",
    send: "Enviar relatório",
    sent: "Relatório enviado. Obrigado!",
    close: "Fechar",
    unavailable: "O envio de bugs está indisponível agora.",
  },
} as const;

const styles = `
  :host{all:initial;color-scheme:dark;font-family:system-ui,-apple-system,sans-serif}
  *,*::before,*::after{box-sizing:border-box}
  button,input,textarea,select{font:inherit}
  .launcher{position:fixed;z-index:2147483000;bottom:22px;display:flex;align-items:center;gap:8px;border:0;border-radius:30px;padding:13px 18px;color:#fff;font-weight:700;box-shadow:0 12px 35px #291a6c66;cursor:pointer}
  .right{right:22px}.left{left:22px}
  .backdrop{position:fixed;inset:0;z-index:2147483001;display:grid;place-items:center;padding:16px;background:#000a;backdrop-filter:blur(6px)}
  .modal{width:min(540px,100%);max-height:90vh;overflow:auto;padding:22px;border:1px solid #373640;border-radius:15px;background:#141419;color:#f7f5ff;box-shadow:0 30px 90px #000}
  .head,.actions,.annotation-head{display:flex;align-items:center;justify-content:space-between;gap:10px}.head{margin-bottom:20px}.head h2{margin:0;font-size:19px}.form{display:flex;flex-direction:column;gap:16px}
  label{display:flex;flex-direction:column;gap:7px;color:#aaa7b2;font-size:12px;font-weight:600}input,textarea,select{padding:11px 12px;border:1px solid #33323b;border-radius:8px;outline:0;background:#0d0d11;color:#fff}textarea{resize:vertical}input:focus,textarea:focus,select:focus{border-color:#7c5cff;box-shadow:0 0 0 3px #7c5cff18}
  .check{flex-direction:row;align-items:center}.check input{accent-color:#7c5cff}.privacy{padding:11px;border:1px solid #294139;border-radius:8px;background:#141e1b;color:#7cc9a9;font-size:11px;line-height:1.5}.actions{justify-content:flex-end}.button{border:1px solid #303038;border-radius:9px;padding:10px 14px;background:#18181e;color:#fff;font-weight:700;cursor:pointer}.primary{border-color:transparent;color:#fff}.icon{border:0;background:transparent;color:#aaa7b2;font-size:22px;cursor:pointer}.wide{width:100%}
  .annotation-head{color:#9896a4;font-size:11px}.preview,.crop-preview{position:relative;overflow:hidden;margin-top:7px;border:1px solid #33323b;border-radius:8px}.preview{cursor:crosshair}.preview img,.crop-preview img{display:block;width:100%;pointer-events:none}.pin{position:absolute;display:grid;place-items:center;width:24px;height:24px;border:2px solid #fff;border-radius:50%;background:#fb6574;color:#fff;font-size:11px;font-weight:800;transform:translate(-50%,-50%)}
  .crop-preview{background:#050507;user-select:none;touch-action:none}.crop-selection{position:absolute;border:2px solid #fff;box-shadow:0 0 0 9999px #000a;cursor:move}.crop-handle{position:absolute;width:16px;height:16px;padding:0;border:2px solid #fff;border-radius:50%;background:#7c5cff}.crop-nw{left:-8px;top:-8px;cursor:nwse-resize}.crop-ne{right:-8px;top:-8px;cursor:nesw-resize}.crop-sw{left:-8px;bottom:-8px;cursor:nesw-resize}.crop-se{right:-8px;bottom:-8px;cursor:nwse-resize}.crop-actions{display:flex;flex-wrap:wrap;justify-content:flex-end;gap:8px;margin-top:9px}.retake{padding:6px 9px;font-size:11px}
  .message{position:fixed;z-index:2147483000;right:22px;bottom:22px;max-width:320px;padding:13px 16px;border:1px solid #55333a;border-radius:10px;background:#26171b;color:#ffb3bb;font:600 13px/1.4 system-ui,sans-serif;box-shadow:0 12px 35px #0005}.success{text-align:center;padding:28px 10px}.success h3{margin:0 0 20px}.hidden{display:none}
  @media(max-width:600px){.launcher span{display:none}.launcher{width:50px;height:50px;justify-content:center;padding:0}.modal{padding:18px}}
`;

let telemetry: TechnicalTelemetry | undefined;
let host: HTMLElement | undefined;
let escapeHandler: ((event: KeyboardEvent) => void) | undefined;

function platform() {
  const userAgent = navigator.userAgent;
  return {
    browser: userAgent.includes("Firefox")
      ? "Firefox"
      : userAgent.includes("Edg")
        ? "Edge"
        : userAgent.includes("Chrome")
          ? "Chrome"
          : userAgent.includes("Safari")
            ? "Safari"
            : "Unknown",
    os: userAgent.includes("Windows")
      ? "Windows"
      : userAgent.includes("Mac")
        ? "macOS"
        : userAgent.includes("Android")
          ? "Android"
          : /iPhone|iPad/.test(userAgent)
            ? "iOS"
            : "Unknown",
  };
}

function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });
}

function destroy() {
  telemetry?.stop();
  telemetry = undefined;
  if (escapeHandler) document.removeEventListener("keydown", escapeHandler);
  escapeHandler = undefined;
  host?.remove();
  host = undefined;
  delete window.BugCue;
}

function showFailure(message: string) {
  host ??= document.body.appendChild(document.createElement("bugcue-widget"));
  const shadow = host.shadowRoot ?? host.attachShadow({ mode: "open" });
  shadow.innerHTML = `<style>${styles}</style><div class="message" role="alert"></div>`;
  const alert = shadow.querySelector<HTMLElement>("[role=alert]");
  if (alert) alert.textContent = message;
}

async function fetchProject(apiBase: string, publicKey: string) {
  const response = await fetch(
    `${apiBase}/api/public/projects/${encodeURIComponent(publicKey)}`,
  );
  if (!response.ok) {
    const payload = (await response.json().catch(() => undefined)) as
      { error?: unknown } | undefined;
    const apiError =
      typeof payload?.error === "string" ? payload.error.toLowerCase() : "";
    if (response.status === 404) throw new Error("Invalid project key.");
    if (response.status === 403 && apiError.includes("paused")) {
      throw new Error("This project is paused.");
    }
    if (response.status === 403 && apiError.includes("origin")) {
      throw new Error("This origin is not allowed.");
    }
    throw new Error("Project configuration could not be loaded.");
  }
  return validateProject(await response.json(), publicKey);
}

function validateProject(value: unknown, publicKey: string): PublicProject {
  if (!value || typeof value !== "object") {
    throw new Error("Project configuration is invalid.");
  }
  const project = value as Record<string, unknown>;
  if (
    typeof project.id !== "string" ||
    project.publicKey !== publicKey ||
    typeof project.url !== "string" ||
    !["en", "pt"].includes(String(project.language)) ||
    !["bottom-right", "bottom-left"].includes(String(project.position)) ||
    typeof project.collectConsole !== "boolean" ||
    typeof project.collectNetwork !== "boolean" ||
    typeof project.active !== "boolean"
  ) {
    throw new Error("Project configuration is invalid.");
  }
  try {
    new URL(project.url);
  } catch {
    throw new Error("Project configuration is invalid.");
  }
  return {
    id: project.id,
    publicKey,
    url: project.url,
    language: project.language as Language,
    position: project.position as WidgetPosition,
    color:
      typeof project.color === "string" && hexColor.test(project.color)
        ? project.color
        : safeColor,
    collectConsole: project.collectConsole,
    collectNetwork: project.collectNetwork,
    active: project.active,
  };
}

function mountInterface(project: PublicProject, apiBase: string) {
  const text = copy[project.language];
  host = document.body.appendChild(document.createElement("bugcue-widget"));
  const shadow = host.attachShadow({ mode: "open" });
  shadow.innerHTML = `<style>${styles}</style><button class="launcher ${project.position === "bottom-left" ? "left" : "right"}" style="background:${project.color}" type="button" aria-label="${text.launcher}">◉ <span>${text.launcher}</span></button><div class="mount"></div>`;
  const launcher = shadow.querySelector<HTMLButtonElement>(".launcher")!;
  const mount = shadow.querySelector<HTMLElement>(".mount")!;
  let screenshot: string | undefined;
  let captured: string | undefined;
  let crop = fullViewportCrop();
  let pins: AnnotationPin[] = [];
  let cleanupCrop = () => undefined;

  const close = () => {
    cleanupCrop();
    mount.replaceChildren();
    launcher.classList.remove("hidden");
  };
  escapeHandler = (event) => {
    if (event.key === "Escape") close();
  };
  document.addEventListener("keydown", escapeHandler);

  launcher.addEventListener("click", () => {
    cleanupCrop();
    screenshot = undefined;
    captured = undefined;
    crop = fullViewportCrop();
    pins = [];
    launcher.classList.add("hidden");
    mount.innerHTML = `<div class="backdrop"><section class="modal" role="dialog" aria-modal="true"><div class="head"><h2>${text.heading}</h2><button class="icon close" type="button" aria-label="${text.close}">×</button></div><form class="form"><label>${text.title}<input name="title" required minlength="3"></label><label>${text.description}<textarea name="description" required minlength="8" rows="4"></textarea></label><label>${text.impact}<select name="priority"><option>Low</option><option selected>Medium</option><option>High</option><option>Critical</option></select></label><label class="check"><input name="capture" type="checkbox" checked> ${text.capture}</label><button class="button wide capture" type="button">${text.captureNow}</button><div class="annotation"></div><div class="privacy">${text.privacy}</div><div class="actions"><button class="button cancel" type="button">${text.cancel}</button><button class="button primary" style="background:${project.color}" type="submit">${text.send}</button></div></form></section></div>`;
    mount.querySelector<HTMLButtonElement>(".close")!.onclick = close;
    mount.querySelector<HTMLButtonElement>(".cancel")!.onclick = close;
    const captureButton = mount.querySelector<HTMLButtonElement>(".capture")!;
    const annotation = mount.querySelector<HTMLElement>(".annotation")!;

    const renderAnnotation = () => {
      cleanupCrop();
      annotation.innerHTML = `<div class="annotation-head"><span>${text.annotate}</span><button class="button retake" type="button">${text.retake}</button></div><div class="preview"><img alt="Screenshot preview"></div>`;
      annotation.querySelector<HTMLImageElement>("img")!.src = screenshot!;
      annotation.querySelector<HTMLButtonElement>(".retake")!.onclick = () =>
        captureButton.click();
      const preview = annotation.querySelector<HTMLElement>(".preview")!;
      preview.onclick = (event) => {
        const bounds = preview.getBoundingClientRect();
        const pin = {
          x: (event.clientX - bounds.left) / bounds.width,
          y: (event.clientY - bounds.top) / bounds.height,
        };
        pins.push(pin);
        const marker = document.createElement("span");
        marker.className = "pin";
        marker.textContent = String(pins.length);
        marker.style.left = `${pin.x * 100}%`;
        marker.style.top = `${pin.y * 100}%`;
        preview.appendChild(marker);
      };
    };

    const renderCrop = () => {
      cleanupCrop();
      annotation.innerHTML = `<div class="annotation-head"><span>${text.selectArea}</span><span>${text.cropHelp}</span></div><div class="crop-preview"><img alt="Captured visible viewport"><div class="crop-selection"><button class="crop-handle crop-nw" data-handle="nw" type="button" aria-label="Resize crop nw"></button><button class="crop-handle crop-ne" data-handle="ne" type="button" aria-label="Resize crop ne"></button><button class="crop-handle crop-sw" data-handle="sw" type="button" aria-label="Resize crop sw"></button><button class="crop-handle crop-se" data-handle="se" type="button" aria-label="Resize crop se"></button></div></div><div class="crop-actions"><button class="button full" type="button">${text.fullArea}</button><button class="button crop-cancel" type="button">${text.cancel}</button><button class="button primary confirm" style="background:${project.color}" type="button">${text.confirmSelection}</button></div>`;
      annotation.querySelector<HTMLImageElement>("img")!.src = captured!;
      const area = annotation.querySelector<HTMLElement>(".crop-preview")!;
      const selection =
        annotation.querySelector<HTMLElement>(".crop-selection")!;
      const paint = () => {
        selection.style.left = `${crop.x * 100}%`;
        selection.style.top = `${crop.y * 100}%`;
        selection.style.width = `${crop.width * 100}%`;
        selection.style.height = `${crop.height * 100}%`;
      };
      paint();
      let drag:
        | { mode: "move" | CropHandle; x: number; y: number; initial: CropRect }
        | undefined;
      const start = (mode: "move" | CropHandle, event: PointerEvent) => {
        event.preventDefault();
        event.stopPropagation();
        drag = { mode, x: event.clientX, y: event.clientY, initial: crop };
      };
      selection.onpointerdown = (event) => start("move", event);
      selection
        .querySelectorAll<HTMLElement>("[data-handle]")
        .forEach((handle) => {
          handle.onpointerdown = (event) =>
            start(handle.dataset.handle as CropHandle, event);
        });
      const move = (event: PointerEvent) => {
        if (!drag) return;
        const bounds = area.getBoundingClientRect();
        const dx = (event.clientX - drag.x) / bounds.width;
        const dy = (event.clientY - drag.y) / bounds.height;
        crop =
          drag.mode === "move"
            ? moveCrop(drag.initial, dx, dy)
            : resizeCrop(drag.initial, drag.mode, dx, dy);
        paint();
      };
      const stop = () => (drag = undefined);
      window.addEventListener("pointermove", move);
      window.addEventListener("pointerup", stop);
      cleanupCrop = () => {
        window.removeEventListener("pointermove", move);
        window.removeEventListener("pointerup", stop);
      };
      annotation.querySelector<HTMLButtonElement>(".full")!.onclick = () => {
        crop = fullViewportCrop();
        paint();
      };
      annotation.querySelector<HTMLButtonElement>(".crop-cancel")!.onclick =
        () => {
          cleanupCrop();
          captured = undefined;
          screenshot = undefined;
          pins = [];
          annotation.replaceChildren();
        };
      annotation.querySelector<HTMLButtonElement>(".confirm")!.onclick =
        async () => {
          if (!captured) return;
          screenshot = await cropScreenshot(captured, crop);
          captured = undefined;
          pins = [];
          renderAnnotation();
        };
    };

    captureButton.onclick = async () => {
      captureButton.disabled = true;
      try {
        captured = await captureVisibleViewport(host);
        screenshot = undefined;
        crop = fullViewportCrop();
        pins = [];
        renderCrop();
      } finally {
        captureButton.disabled = false;
      }
    };
    mount.querySelector<HTMLFormElement>("form")!.onsubmit = async (event) => {
      event.preventDefault();
      const form = event.currentTarget as HTMLFormElement;
      const submit = form.querySelector<HTMLButtonElement>("[type=submit]")!;
      submit.disabled = true;
      try {
        const data = new FormData(form);
        const includeCapture = data.get("capture") === "on";
        let screenshotPayload: string | undefined;
        if (includeCapture && screenshot) {
          screenshotPayload = await blobToDataUrl(
            await prepareScreenshotBlob(screenshot, pins),
          );
        }
        const technical = platform();
        const response = await fetch(`${apiBase}/api/public/reports`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            projectKey: project.publicKey,
            title: data.get("title"),
            description: data.get("description"),
            priority: data.get("priority") as Priority,
            screenshot: screenshotPayload,
            page: location.href,
            resolution: `${innerWidth} × ${innerHeight}`,
            browser: technical.browser,
            os: technical.os,
            consoleErrors: telemetry?.consoleErrors ?? [],
            failedRequests: telemetry?.failedRequests ?? [],
          }),
        });
        if (!response.ok) throw new Error("Report submission failed.");
        mount.innerHTML = `<div class="backdrop"><section class="modal success" role="dialog"><h3>${text.sent}</h3><button class="button done" type="button">${text.close}</button></section></div>`;
        mount.querySelector<HTMLButtonElement>(".done")!.onclick = close;
      } catch {
        const error = document.createElement("div");
        error.className = "privacy";
        error.setAttribute("role", "alert");
        error.textContent = text.unavailable;
        form.prepend(error);
      } finally {
        submit.disabled = false;
      }
    };
  });
}

export async function initializeWidget(publicKey: string, apiBase: string) {
  if (window.BugCue) return window.BugCue;
  window.BugCue = { destroy };
  try {
    if (!publicKey || !apiBase)
      throw new Error("Widget configuration is missing.");
    const normalizedApiBase = new URL(apiBase).origin;
    const project = await fetchProject(normalizedApiBase, publicKey);
    if (!project.active) throw new Error("This project is paused.");
    if (new URL(project.url).origin !== location.origin) {
      throw new Error("This origin is not allowed.");
    }
    telemetry = startTechnicalTelemetry(project);
    mountInterface(project, normalizedApiBase);
  } catch (error) {
    showFailure(error instanceof Error ? error.message : copy.en.unavailable);
  }
  return window.BugCue;
}

const script = document.currentScript as HTMLScriptElement | null;
if (script) {
  void initializeWidget(
    script.dataset.project ?? "",
    script.dataset.apiBase ?? location.origin,
  );
}
