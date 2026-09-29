import html2canvas from "html2canvas";
import type { AnnotationPin } from "../types";

const MAX_BYTES = 800 * 1024;
const MAX_DIMENSION = 1920;
const MIN_CROP_SIZE = 0.05;

export type CropRect = { x: number; y: number; width: number; height: number };
export type CropHandle = "nw" | "ne" | "sw" | "se";

export const fullViewportCrop = (): CropRect => ({
  x: 0,
  y: 0,
  width: 1,
  height: 1,
});

const clamp = (value: number, minimum: number, maximum: number) =>
  Math.min(maximum, Math.max(minimum, value));

export function moveCrop(crop: CropRect, dx: number, dy: number): CropRect {
  return {
    ...crop,
    x: clamp(crop.x + dx, 0, 1 - crop.width),
    y: clamp(crop.y + dy, 0, 1 - crop.height),
  };
}

export function resizeCrop(
  crop: CropRect,
  handle: CropHandle,
  dx: number,
  dy: number,
): CropRect {
  let left = crop.x;
  let top = crop.y;
  let right = crop.x + crop.width;
  let bottom = crop.y + crop.height;
  if (handle.includes("w")) left = clamp(left + dx, 0, right - MIN_CROP_SIZE);
  if (handle.includes("e")) right = clamp(right + dx, left + MIN_CROP_SIZE, 1);
  if (handle.includes("n")) top = clamp(top + dy, 0, bottom - MIN_CROP_SIZE);
  if (handle.includes("s")) bottom = clamp(bottom + dy, top + MIN_CROP_SIZE, 1);
  return { x: left, y: top, width: right - left, height: bottom - top };
}

export function cropInSourcePixels(
  crop: CropRect,
  sourceWidth: number,
  sourceHeight: number,
) {
  const x = Math.round(crop.x * sourceWidth);
  const y = Math.round(crop.y * sourceHeight);
  const width = Math.max(1, Math.round(crop.width * sourceWidth));
  const height = Math.max(1, Math.round(crop.height * sourceHeight));
  return {
    x: Math.min(x, sourceWidth - 1),
    y: Math.min(y, sourceHeight - 1),
    width: Math.min(width, sourceWidth - x),
    height: Math.min(height, sourceHeight - y),
  };
}

export const annotationRadius = (width: number, height: number) =>
  clamp(Math.round(Math.min(width, height) * 0.018), 12, 20);

export const annotationPosition = (
  pin: AnnotationPin,
  width: number,
  height: number,
) => ({ x: pin.x * width, y: pin.y * height });

export function isPrivateCaptureElement(element: Element, widget?: Element) {
  return (
    element === widget ||
    element.matches(
      'input[type="password"],[data-bugcue-private],.modal-backdrop,.widget-launcher',
    )
  );
}

export function viewportCaptureOptions(widget?: Element) {
  return {
    useCORS: true,
    x: window.scrollX,
    y: window.scrollY,
    width: window.innerWidth,
    height: window.innerHeight,
    windowWidth: window.innerWidth,
    windowHeight: window.innerHeight,
    ignoreElements: (element: Element) =>
      isPrivateCaptureElement(element, widget),
  };
}

export async function captureVisibleViewport(widget?: Element) {
  const canvas = await html2canvas(
    document.documentElement,
    viewportCaptureOptions(widget),
  );
  return canvas.toDataURL("image/png");
}

export async function cropScreenshot(source: string, crop: CropRect) {
  const image = new Image();
  image.src = source;
  await image.decode();
  const sourceCrop = cropInSourcePixels(
    crop,
    image.naturalWidth || image.width,
    image.naturalHeight || image.height,
  );
  const canvas = document.createElement("canvas");
  canvas.width = sourceCrop.width;
  canvas.height = sourceCrop.height;
  const context = canvas.getContext("2d");
  if (!context) throw new Error("Canvas is unavailable");
  context.drawImage(
    image,
    sourceCrop.x,
    sourceCrop.y,
    sourceCrop.width,
    sourceCrop.height,
    0,
    0,
    canvas.width,
    canvas.height,
  );
  const webp = canvas.toDataURL("image/webp", 0.92);
  return webp.startsWith("data:image/webp")
    ? webp
    : canvas.toDataURL("image/jpeg", 0.92);
}

function toBlob(
  canvas: HTMLCanvasElement,
  type: string,
  quality: number,
): Promise<Blob | null> {
  return new Promise((resolve) => canvas.toBlob(resolve, type, quality));
}

async function encode(canvas: HTMLCanvasElement, quality: number) {
  const webp = await toBlob(canvas, "image/webp", quality);
  if (webp?.type === "image/webp") return webp;
  return toBlob(canvas, "image/jpeg", quality);
}

function drawPins(
  context: CanvasRenderingContext2D,
  canvas: HTMLCanvasElement,
  pins: AnnotationPin[],
) {
  pins.forEach((pin, index) => {
    const { x, y } = annotationPosition(pin, canvas.width, canvas.height);
    const radius = annotationRadius(canvas.width, canvas.height);
    context.fillStyle = "#fb6574";
    context.beginPath();
    context.arc(x, y, radius, 0, Math.PI * 2);
    context.fill();
    context.fillStyle = "white";
    context.font = `700 ${radius}px sans-serif`;
    context.textAlign = "center";
    context.textBaseline = "middle";
    context.fillText(String(index + 1), x, y + 1);
  });
}

export async function prepareScreenshotBlob(
  source: string,
  pins: AnnotationPin[],
): Promise<Blob> {
  const image = new Image();
  image.src = source;
  await image.decode();
  const scale = Math.min(
    1,
    MAX_DIMENSION / Math.max(image.width, image.height),
  );
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(image.width * scale));
  canvas.height = Math.max(1, Math.round(image.height * scale));
  const context = canvas.getContext("2d");
  if (!context) throw new Error("Canvas is unavailable");
  context.drawImage(image, 0, 0, canvas.width, canvas.height);
  drawPins(context, canvas, pins);

  let quality = 0.82;
  let blob = await encode(canvas, quality);
  while (blob && blob.size > MAX_BYTES && quality > 0.42) {
    quality -= 0.08;
    blob = await encode(canvas, quality);
  }
  while (blob && blob.size > MAX_BYTES && canvas.width > 640) {
    const resized = document.createElement("canvas");
    resized.width = Math.round(canvas.width * 0.82);
    resized.height = Math.round(canvas.height * 0.82);
    resized
      .getContext("2d")
      ?.drawImage(canvas, 0, 0, resized.width, resized.height);
    canvas.width = resized.width;
    canvas.height = resized.height;
    context.drawImage(resized, 0, 0);
    blob = await encode(canvas, 0.58);
  }
  if (!blob) throw new Error("Screenshot encoding failed");
  return blob;
}
