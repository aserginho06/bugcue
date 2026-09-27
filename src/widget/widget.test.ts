// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { initializeWidget } from "./index";

const originalFetch = window.fetch;

const project = {
  id: "p_aurora",
  publicKey: "pk_test_aurora7x9",
  url: location.origin,
  language: "en",
  position: "bottom-right",
  color: "#7c5cff",
  collectConsole: true,
  collectNetwork: true,
  active: true,
};

beforeEach(() => {
  document.body.replaceChildren();
  delete window.BugCue;
});

afterEach(() => {
  window.BugCue?.destroy();
  window.fetch = originalFetch;
  vi.restoreAllMocks();
});

describe("external widget", () => {
  it("mounts once in Shadow DOM and destroys cleanly", async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(JSON.stringify(project), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      }),
    );
    window.fetch = fetchMock;
    const first = await initializeWidget(project.publicKey, location.origin);
    const second = await initializeWidget(project.publicKey, location.origin);
    const widgets = document.querySelectorAll("bugcue-widget");
    expect(first).toBe(second);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(widgets).toHaveLength(1);
    expect(widgets[0].shadowRoot?.querySelector(".launcher")).not.toBeNull();
    first?.destroy();
    expect(document.querySelector("bugcue-widget")).toBeNull();
    expect(window.fetch).toBe(fetchMock);
  });

  it.each([
    ["paused project", { ...project, active: false }, "paused"],
    [
      "foreign origin",
      { ...project, url: "https://foreign.example" },
      "origin",
    ],
  ])("blocks %s", async (_case, configuration, message) => {
    window.fetch = vi.fn().mockResolvedValue(
      new Response(JSON.stringify(configuration), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      }),
    );
    await initializeWidget(project.publicKey, location.origin);
    const alert = document
      .querySelector("bugcue-widget")
      ?.shadowRoot?.querySelector("[role=alert]");
    expect(alert?.textContent?.toLowerCase()).toContain(message);
  });

  it("shows a friendly error when the API fails", async () => {
    window.fetch = vi.fn().mockRejectedValue(new Error("network failure"));
    await initializeWidget(project.publicKey, location.origin);
    const alert = document
      .querySelector("bugcue-widget")
      ?.shadowRoot?.querySelector("[role=alert]");
    expect(alert?.textContent).toContain("network failure");
  });

  it("shows a friendly error for an unknown public key", async () => {
    window.fetch = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ error: "Project not found." }), {
        status: 404,
        headers: { "Content-Type": "application/json" },
      }),
    );
    await initializeWidget("pk_test_missing", location.origin);
    const alert = document
      .querySelector("bugcue-widget")
      ?.shadowRoot?.querySelector("[role=alert]");
    expect(alert?.textContent).toContain("Invalid project key");
  });

  it.each([
    ["inactive project", "Project is paused.", "paused"],
    ["wrong origin", "Origin is not allowed.", "origin"],
  ])(
    "shows a readable API error for an %s",
    async (_case, apiError, message) => {
      window.fetch = vi.fn().mockResolvedValue(
        new Response(JSON.stringify({ error: apiError }), {
          status: 403,
          headers: { "Content-Type": "application/json" },
        }),
      );
      await initializeWidget(project.publicKey, location.origin);
      const alert = document
        .querySelector("bugcue-widget")
        ?.shadowRoot?.querySelector("[role=alert]");
      expect(alert?.textContent?.toLowerCase()).toContain(message);
    },
  );

  it("uses a safe color fallback and rejects malformed configuration", async () => {
    window.fetch = vi.fn().mockResolvedValueOnce(
      new Response(
        JSON.stringify({ ...project, color: "url(javascript:bad)" }),
        {
          status: 200,
          headers: { "Content-Type": "application/json" },
        },
      ),
    );
    await initializeWidget(project.publicKey, location.origin);
    const launcher = document
      .querySelector("bugcue-widget")
      ?.shadowRoot?.querySelector<HTMLElement>(".launcher");
    expect(launcher?.style.background).toBe("#7c5cff");
    window.BugCue?.destroy();

    window.fetch = vi.fn().mockResolvedValueOnce(
      new Response(JSON.stringify({ ...project, language: "es" }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      }),
    );
    await initializeWidget(project.publicKey, location.origin);
    const alert = document
      .querySelector("bugcue-widget")
      ?.shadowRoot?.querySelector("[role=alert]");
    expect(alert?.textContent).toContain("Project configuration is invalid");
  });
});
