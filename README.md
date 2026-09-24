# BugCue 0.1.1 — Technical Hardening

A local-first visual bug reporting SaaS prototype. It includes a marketing site, dashboard, project management, report workflow, and an embeddable-style demo widget.

## Run locally

Use Node.js `24.16.0` (LTS Krypton), pinned in `.nvmrc` and `package.json`.

```bash
npm ci
npm run dev
```

Open `http://localhost:5173`. Production validation: `npm run build && npm run preview`.

Run unit tests:

```bash
npm test
```

Run the end-to-end smoke check with Playwright Chromium:

```bash
npm run test:smoke
```

The smoke runner starts and stops Vite and serves a plain external page on a second origin. It verifies installation with a project public key, allowed-origin enforcement, IndexedDB screenshot storage, report persistence, Portuguese UI, mobile layout, and browser console.

Run the complete gate with:

```bash
npm run validate
```

## Architecture

React + TypeScript + Vite + React Router. Structured project, report, and setting data goes through repositories in `src/repositories`. Screenshots are stored separately in IndexedDB so Base64 payloads never consume the small localStorage quota. The key-value storage adapter is injectable for tests and can later be replaced by an API without changing pages.

The demo widget resolves its project by `pk_test_*` public key and enforces project active state, allowed origin, language, position, color, and telemetry flags. It captures the visible page with `html2canvas`, supports numbered screenshot markers, explicitly excludes password fields and `[data-bugcue-private]`, and still submits when capture fails or is disabled.

Console collection records only error text. Failed network collection records method, origin/path, and status; query strings and request bodies are discarded. The widget never reads cookies, tokens, request bodies, or keystrokes.

## Prototype limitations

- Local browser storage only; no authentication or multi-user sync.
- The project registry and public API are development-only memory state; restarting Vite clears them until the dashboard syncs again.
- Telemetry covers `console.error` and requests made through `fetch`; XHR and browser-internal requests are not intercepted yet.
- Payments are intentionally not implemented.
