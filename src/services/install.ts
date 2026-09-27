export function projectOrigin(url: string) {
  return new URL(url).origin;
}

export function installationSnippet(
  publicKey: string,
  widgetOrigin: string,
  apiBase: string,
) {
  return `<script
  src="${new URL("/widget.js", widgetOrigin).toString()}"
  data-project="${publicKey}"
  data-api-base="${new URL(apiBase).origin}">
</script>`;
}

export function externalTestPageUrl(
  projectUrl: string,
  publicKey: string,
  widgetOrigin: string,
  apiBase: string,
) {
  const url = new URL("/external-demo.html", projectOrigin(projectUrl));
  url.searchParams.set("project", publicKey);
  url.searchParams.set(
    "widget",
    new URL("/widget.js", widgetOrigin).toString(),
  );
  url.searchParams.set("api", new URL(apiBase).origin);
  return url.toString();
}
