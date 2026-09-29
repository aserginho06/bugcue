import { spawn, spawnSync } from "node:child_process";
import { once } from "node:events";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import process from "node:process";
import { chromium } from "playwright";

const host = "127.0.0.1";
const appPort = 4178;
const apiPort = 3001;
const externalPort = 4179;
const foreignPort = 4180;
const appUrl = `http://${host}:${appPort}`;
const apiUrl = `http://${host}:${apiPort}`;
const externalUrl = `http://${host}:${externalPort}`;
const foreignUrl = `http://${host}:${foreignPort}`;

function externalDemoUrl(origin, project) {
  const url = new URL("/external-demo.html", origin);
  url.searchParams.set("project", project);
  url.searchParams.set("widget", `${appUrl}/widget.js`);
  url.searchParams.set("api", apiUrl);
  return url.toString();
}

async function startStaticDemo(port) {
  const html = await readFile("public/external-demo.html");
  const server = createServer((_request, response) => {
    response.writeHead(200, {
      "Content-Type": "text/html; charset=utf-8",
      "Cache-Control": "no-store",
    });
    response.end(html);
  });
  await new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(port, host, resolve);
  });
  return server;
}

async function stopStaticServer(server) {
  if (!server?.listening) return;
  await new Promise((resolve, reject) =>
    server.close((error) => (error ? reject(error) : resolve())),
  );
}

async function waitForUrl(url, child, output, label) {
  for (let attempt = 0; attempt < 80; attempt += 1) {
    if (child.exitCode !== null) {
      throw new Error(`${label} exited before readiness: ${output()}`);
    }
    try {
      await fetch(url);
      return;
    } catch {
      await new Promise((resolve) => setTimeout(resolve, 250));
    }
  }
  throw new Error(`${label} did not become ready: ${output()}`);
}

async function stopProcess(child) {
  if (!child?.pid || child.exitCode !== null) return;
  if (process.platform === "win32") {
    spawnSync("taskkill", ["/pid", String(child.pid), "/t", "/f"], {
      stdio: "ignore",
    });
  } else {
    process.kill(-child.pid, "SIGTERM");
  }
  await Promise.race([
    once(child, "exit"),
    new Promise((resolve) => setTimeout(resolve, 5000)),
  ]);
  if (child.exitCode === null) child.kill("SIGKILL");
}

function trackedProcess(command, args, options = {}) {
  const child = spawn(command, args, {
    stdio: "pipe",
    detached: process.platform !== "win32",
    ...options,
  });
  let output = "";
  child.stdout.on("data", (chunk) => (output += chunk));
  child.stderr.on("data", (chunk) => (output += chunk));
  return { child, output: () => output };
}

async function expectButtonContrast(locator, label) {
  const { color, backgroundColor } = await locator.evaluate((element) => {
    const style = getComputedStyle(element);
    return { color: style.color, backgroundColor: style.backgroundColor };
  });
  const channels = (value) =>
    value
      .match(/[\d.]+/g)
      ?.slice(0, 3)
      .map(Number);
  const luminance = (value) => {
    const rgb = channels(value);
    if (!rgb) return 0;
    const linear = rgb.map((channel) => {
      const normalized = channel / 255;
      return normalized <= 0.04045
        ? normalized / 12.92
        : ((normalized + 0.055) / 1.055) ** 2.4;
    });
    return 0.2126 * linear[0] + 0.7152 * linear[1] + 0.0722 * linear[2];
  };
  const foreground = luminance(color);
  const background = luminance(backgroundColor);
  const ratio =
    (Math.max(foreground, background) + 0.05) /
    (Math.min(foreground, background) + 0.05);
  if (ratio < 3) {
    throw new Error(`${label} has insufficient contrast (${ratio.toFixed(2)})`);
  }
}

const smokeDirectory = await mkdtemp(join(tmpdir(), "bugcue-smoke-"));
const startApi = () =>
  trackedProcess(
    process.execPath,
    ["node_modules/tsx/dist/cli.mjs", "server/src/index.ts"],
    {
      env: {
        ...process.env,
        API_PORT: String(apiPort),
        APP_ORIGIN: appUrl,
        DATABASE_PATH: join(smokeDirectory, "smoke.sqlite"),
        UPLOAD_DIR: join(smokeDirectory, "uploads"),
        NODE_ENV: "development",
      },
    },
  );
const startFrontend = () =>
  trackedProcess(process.execPath, [
    "node_modules/vite/bin/vite.js",
    "preview",
    "--host",
    host,
    "--port",
    String(appPort),
    "--strictPort",
  ]);

let api = startApi();
let frontend = startFrontend();

let browser;
let externalServer;
let foreignServer;

try {
  await Promise.all([
    waitForUrl(`${apiUrl}/api/auth/me`, api.child, api.output, "API"),
    waitForUrl(appUrl, frontend.child, frontend.output, "Vite preview"),
  ]);
  [externalServer, foreignServer] = await Promise.all([
    startStaticDemo(externalPort),
    startStaticDemo(foreignPort),
  ]);
  browser = await chromium.launch({ headless: true });
  const page = await browser.newPage({
    viewport: { width: 1440, height: 1000 },
  });
  await page.route("https://fonts.googleapis.com/**", (route) =>
    route.fulfill({ status: 200, contentType: "text/css", body: "" }),
  );
  await page.route("https://fonts.gstatic.com/**", (route) =>
    route.fulfill({ status: 200, body: "" }),
  );
  await page.goto(appUrl);
  await page
    .locator("header")
    .getByRole("link", { name: "Demo", exact: true })
    .click();
  await page.waitForURL(`${appUrl}/demo`);
  await page.getByRole("button", { name: "Report a problem" }).waitFor();
  await page.getByRole("button", { name: "Report a problem" }).click();
  await page.getByLabel("Short title").fill("Public demo smoke report");
  await page
    .getByLabel("What happened?")
    .fill("The production demo widget accepted this test report.");
  await page.getByLabel("Include a screenshot").uncheck();
  await page.getByRole("button", { name: "Send report" }).click();
  await page.getByText("Report sent. Thank you!").waitFor();

  await page.goto(`${appUrl}/app`);
  await page.waitForURL(`${appUrl}/login`);
  await page.goto(`${appUrl}/register`);
  await page.getByLabel("Full name").fill("Smoke Owner");
  await page.getByLabel("Email").fill("smoke@example.com");
  await page.getByLabel("Password").fill("password123");
  await page.getByRole("button", { name: "Create account" }).click();
  await page.waitForURL(`${appUrl}/app`);
  await page.getByText("WORKSPACE OVERVIEW").waitFor();
  await page.getByText("Good morning, Smoke Owner.").waitFor();
  const errors = [];
  const onConsole = (message) => {
    if (message.type() === "error") errors.push(message.text());
  };
  const onPageError = (error) => errors.push(error.message);
  const onResponse = (response) => {
    if (response.status() >= 500) {
      errors.push(
        `${response.status()} ${response.request().method()} ${response.url()}`,
      );
    }
  };
  page.on("console", onConsole);
  page.on("pageerror", onPageError);
  page.on("response", onResponse);

  await page.goto(`${appUrl}/app/projects`);
  await page.getByRole("button", { name: "New project" }).click();
  await page.getByLabel("Project name").fill("External Smoke Project");
  await page.getByLabel("Allowed URL").fill(externalUrl);
  await page.getByRole("button", { name: "Save project" }).click();
  const projectCard = page
    .locator(".project-card")
    .filter({ hasText: "External Smoke Project" });
  await projectCard.waitFor();
  const publicKey = (await projectCard.locator("code").textContent())?.trim();
  if (!publicKey)
    throw new Error("Created project did not expose its public key");
  await projectCard.getByRole("link", { name: "Install" }).click();
  await page.waitForURL(/\/app\/projects\/[^/]+\/install$/);
  await page.getByText(`${externalUrl}`).waitFor();
  const installCode = await page.locator(".install-code").textContent();
  if (
    !installCode?.includes(`${appUrl}/widget.js`) ||
    !installCode.includes(publicKey)
  ) {
    throw new Error("Installation snippet has the wrong widget URL or key");
  }
  await page.locator("main").getByRole("link", { name: "Projects" }).click();

  await page.getByRole("button", { name: "New project" }).click();
  await page.getByLabel("Project name").fill("BugCue Dashboard");
  await page.getByLabel("Allowed URL").fill(appUrl);
  await page.getByRole("button", { name: "Save project" }).click();
  await page
    .locator(".project-card")
    .filter({ hasText: "BugCue Dashboard" })
    .waitFor();
  await page.getByRole("button", { name: "Report a problem" }).waitFor();
  await page.goto(`${appUrl}/app`);
  await page.getByText("Good morning, Smoke Owner.").waitFor();
  await page.getByRole("button", { name: "Report a problem" }).click();
  const cancelButton = page.getByRole("button", { name: "Cancel" });
  const captureButton = page.getByRole("button", {
    name: "Capture visible page",
  });
  await expectButtonContrast(cancelButton, "Cancel");
  await expectButtonContrast(captureButton, "Capture visible page");
  await page.getByLabel("Short title").fill("Dashboard widget report");
  await page
    .getByLabel("What happened?")
    .fill("The authenticated dashboard widget sent this report.");
  await page.getByLabel("Include a screenshot").uncheck();
  await page.getByRole("button", { name: "Send report" }).click();
  await page.getByText("Report sent. Thank you!").waitFor();
  await page.getByRole("button", { name: "Done" }).click();
  await page.goto(`${appUrl}/app/reports`);
  await page.getByRole("button", { name: "Report a problem" }).waitFor();
  await page.getByText("Dashboard widget report").waitFor();
  await page.reload({ waitUntil: "networkidle" });
  if (
    (await page
      .getByText("Dashboard widget report", { exact: true })
      .count()) !== 1
  ) {
    throw new Error("Report refresh created a duplicate dashboard entry");
  }

  const foreignPage = await browser.newPage();
  await foreignPage.goto(externalDemoUrl(foreignUrl, publicKey), {
    waitUntil: "networkidle",
  });
  await foreignPage.locator("bugcue-widget").waitFor({ state: "attached" });
  await foreignPage.getByText("This origin is not allowed.").waitFor();
  await foreignPage.close();

  const invalidPage = await browser.newPage();
  await invalidPage.goto(externalDemoUrl(externalUrl, "pk_invalid"), {
    waitUntil: "networkidle",
  });
  await invalidPage.getByText("Invalid project key.").waitFor();
  await invalidPage.close();

  const externalPage = await browser.newPage();
  await externalPage.goto(externalDemoUrl(externalUrl, publicKey), {
    waitUntil: "networkidle",
  });
  const widget = externalPage.locator("bugcue-widget");
  await widget.waitFor({ state: "attached" });
  if (!(await widget.evaluate((element) => Boolean(element.shadowRoot)))) {
    throw new Error("External widget did not mount in Shadow DOM");
  }
  await externalPage.getByRole("button", { name: "Report a problem" }).click();
  await externalPage
    .getByLabel("Short title")
    .fill("Cancelled crop smoke report");
  await externalPage
    .getByLabel("What happened?")
    .fill("The report still submits after cancelling screenshot selection.");
  await externalPage
    .getByRole("button", { name: "Capture visible page" })
    .click();
  const cropSelection = externalPage.locator(".crop-selection");
  await cropSelection.waitFor();
  const cropBefore = await cropSelection.boundingBox();
  if (!cropBefore) throw new Error("Screenshot crop selection was not visible");
  const southeast = externalPage.getByRole("button", {
    name: "Resize crop se",
  });
  await southeast.evaluate((element) => {
    const bounds = element.getBoundingClientRect();
    const x = bounds.left + bounds.width / 2;
    const y = bounds.top + bounds.height / 2;
    element.dispatchEvent(
      new PointerEvent("pointerdown", {
        bubbles: true,
        clientX: x,
        clientY: y,
      }),
    );
    window.dispatchEvent(
      new PointerEvent("pointermove", {
        bubbles: true,
        clientX: x - 60,
        clientY: y - 40,
      }),
    );
    window.dispatchEvent(new PointerEvent("pointerup", { bubbles: true }));
  });
  const cropAfter = await cropSelection.boundingBox();
  if (!cropAfter || cropAfter.width >= cropBefore.width) {
    throw new Error("Screenshot crop selection did not resize");
  }
  await externalPage
    .getByRole("button", { name: "Use full visible area" })
    .click();
  await externalPage.getByRole("button", { name: "Confirm selection" }).click();
  await externalPage.locator(".preview").waitFor();
  await externalPage.getByRole("button", { name: "Retake screenshot" }).click();
  await externalPage.locator(".crop-selection").waitFor();
  await externalPage
    .getByRole("button", { name: "Cancel", exact: true })
    .first()
    .click();
  await externalPage.getByLabel("Include a screenshot").uncheck();
  await externalPage.getByRole("button", { name: "Send report" }).click();
  await externalPage.getByText("Report sent. Thank you!").waitFor();
  await externalPage.getByRole("button", { name: "Close" }).click();
  await externalPage.getByRole("button", { name: "Report a problem" }).click();
  await externalPage.getByLabel("Short title").fill("Backend smoke report");
  await externalPage
    .getByLabel("What happened?")
    .fill(
      "The external widget reached the real API with a cropped screenshot.",
    );
  await externalPage
    .getByRole("button", { name: "Capture visible page" })
    .click();
  await externalPage.getByRole("button", { name: "Confirm selection" }).click();
  await externalPage.locator(".preview").waitFor();
  await externalPage.getByRole("button", { name: "Send report" }).click();
  await externalPage.getByText("Report sent. Thank you!").waitFor();
  await externalPage.close();

  await page.bringToFront();
  await page.evaluate(() => window.dispatchEvent(new Event("focus")));
  await page.getByText("Backend smoke report").waitFor();
  await Promise.all([
    page.waitForURL(/\/app\/reports\/rep_/),
    page.getByText("Backend smoke report").click(),
  ]);
  await page.getByText("Reported on External Smoke Project").waitFor();
  await page.getByText("Chrome", { exact: true }).waitFor();
  await page.getByText("Windows", { exact: true }).waitFor();
  await page.getByText(/^\d+ × \d+$/).waitFor();
  await page
    .getByRole("link", { name: `${externalUrl}/external-demo.html` })
    .waitFor();
  await page.getByRole("img", { name: "Page captured with report" }).waitFor();
  await page.getByLabel("Add internal comment").fill("Persisted smoke comment");
  await page.getByRole("button", { name: "Add comment" }).click();
  await page.getByText("Persisted smoke comment").waitFor();
  const management = page.locator(".detail-side");
  await Promise.all([
    page.waitForResponse(
      (response) => response.request().method() === "PATCH" && response.ok(),
    ),
    management.getByLabel("Status").selectOption("Investigating"),
  ]);
  await Promise.all([
    page.waitForResponse(
      (response) => response.request().method() === "PATCH" && response.ok(),
    ),
    management.getByLabel("Priority").selectOption("Critical"),
  ]);

  const persistedReportUrl = page.url();
  await page.goto("about:blank");
  await Promise.all([stopProcess(frontend.child), stopProcess(api.child)]);
  api = startApi();
  frontend = startFrontend();
  await Promise.all([
    waitForUrl(`${apiUrl}/api/auth/me`, api.child, api.output, "restarted API"),
    waitForUrl(
      appUrl,
      frontend.child,
      frontend.output,
      "restarted Vite preview",
    ),
  ]);
  const persistedDemo = await fetch(
    `${apiUrl}/api/public/projects/pk_demo_bugcue`,
    { headers: { Origin: appUrl } },
  );
  if (!persistedDemo.ok) {
    throw new Error("Demo project did not persist after the API restart");
  }
  await page.goto(persistedReportUrl, { waitUntil: "networkidle" });
  await page.getByText("Persisted smoke comment").waitFor();
  await page.getByRole("img", { name: "Page captured with report" }).waitFor();
  if (
    (await management.getByLabel("Status").inputValue()) !== "Investigating"
  ) {
    throw new Error("Report status did not persist through the API");
  }
  if ((await management.getByLabel("Priority").inputValue()) !== "Critical") {
    throw new Error("Report priority did not persist through the API");
  }

  if (errors.length)
    throw new Error(
      `Browser console errors: ${errors.join(" | ")}\nAPI output: ${api.output()}`,
    );
  page.off("console", onConsole);
  page.off("pageerror", onPageError);
  page.off("response", onResponse);
  await page.getByRole("button", { name: "Sign out" }).click();
  await page.waitForURL(`${appUrl}/login`);
  await page.goto(`${appUrl}/app/reports`);
  await page.waitForURL(`${appUrl}/login`);
  console.log(
    "Smoke test passed: landing demo CTA, public demo report and project persistence after restart; auth, external widget, report workflow, logout and protected access.",
  );
} finally {
  await browser?.close();
  await Promise.all([
    stopStaticServer(externalServer),
    stopStaticServer(foreignServer),
  ]);
  await Promise.all([stopProcess(frontend.child), stopProcess(api.child)]);
  await rm(smokeDirectory, { recursive: true, force: true });
}
