import type { AnnotationPin } from "../types";

const MAX_BYTES = 800 * 1024;
const MAX_DIMENSION = 1920;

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
    const x = pin.x * canvas.width;
    const y = pin.y * canvas.height;
    const radius = Math.max(14, canvas.width * 0.012);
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
