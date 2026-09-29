// @vitest-environment happy-dom
import { describe, expect, it } from "vitest";
import {
  annotationPosition,
  annotationRadius,
  cropInSourcePixels,
  fullViewportCrop,
  isPrivateCaptureElement,
  moveCrop,
  resizeCrop,
  viewportCaptureOptions,
} from "./screenshot";

describe("screenshot selection", () => {
  it("captures only the visible viewport and defaults to its full bounds", () => {
    Object.defineProperties(window, {
      innerWidth: { value: 1280, configurable: true },
      innerHeight: { value: 720, configurable: true },
      scrollX: { value: 40, configurable: true },
      scrollY: { value: 90, configurable: true },
    });
    expect(viewportCaptureOptions()).toMatchObject({
      x: 40,
      y: 90,
      width: 1280,
      height: 720,
      windowWidth: 1280,
      windowHeight: 720,
    });
    expect(fullViewportCrop()).toEqual({ x: 0, y: 0, width: 1, height: 1 });
  });

  it("moves and resizes the crop while keeping it in bounds", () => {
    const crop = { x: 0.2, y: 0.2, width: 0.5, height: 0.5 };
    expect(moveCrop(crop, 0.2, -0.1)).toEqual({
      x: 0.4,
      y: 0.1,
      width: 0.5,
      height: 0.5,
    });
    const resized = resizeCrop(crop, "se", 0.2, 0.1);
    expect(resized).toMatchObject({ x: 0.2, y: 0.2 });
    expect(resized.width).toBeCloseTo(0.7);
    expect(resized.height).toBeCloseTo(0.6);
  });

  it("maps preview coordinates to undistorted source dimensions", () => {
    const mapped = cropInSourcePixels(
      { x: 0.25, y: 0.1, width: 0.5, height: 0.4 },
      2000,
      1000,
    );
    expect(mapped).toEqual({ x: 500, y: 100, width: 1000, height: 400 });
    expect(mapped.width / mapped.height).toBe(2.5);
  });

  it("keeps annotations relative to the crop with a readable clamped marker", () => {
    expect(annotationPosition({ x: 0.5, y: 0.25 }, 800, 400)).toEqual({
      x: 400,
      y: 100,
    });
    expect(annotationRadius(300, 200)).toBe(12);
    expect(annotationRadius(4000, 3000)).toBe(20);
  });

  it("keeps existing privacy exclusions", () => {
    const password = document.createElement("input");
    password.type = "password";
    const privateArea = document.createElement("div");
    privateArea.dataset.bugcuePrivate = "";
    const widget = document.createElement("bugcue-widget");
    expect(isPrivateCaptureElement(password)).toBe(true);
    expect(isPrivateCaptureElement(privateArea)).toBe(true);
    expect(isPrivateCaptureElement(widget, widget)).toBe(true);
    expect(isPrivateCaptureElement(document.createElement("main"))).toBe(false);
  });
});
