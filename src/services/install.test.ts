import { describe, expect, it } from "vitest";
import {
  externalTestPageUrl,
  installationSnippet,
  projectOrigin,
} from "./install";

describe("project installation", () => {
  it("builds a snippet with the production widget URL and public key", () => {
    expect(
      installationSnippet(
        "pk_test_aurora7x9",
        "https://app.bugcue.com/app/projects",
        "https://app.bugcue.com",
      ),
    ).toContain(
      'src="https://app.bugcue.com/widget.js"\n  data-project="pk_test_aurora7x9"',
    );
  });

  it("uses the configured origin for every path", () => {
    expect(projectOrigin("https://example.com/products/123?draft=true")).toBe(
      "https://example.com",
    );
  });

  it("builds an external test page URL without credentials", () => {
    const url = new URL(
      externalTestPageUrl(
        "https://example.com/login",
        "pk_public",
        "https://app.bugcue.com",
        "https://app.bugcue.com",
      ),
    );
    expect(url.origin).toBe("https://example.com");
    expect(url.searchParams.get("project")).toBe("pk_public");
    expect(url.searchParams.get("widget")).toBe(
      "https://app.bugcue.com/widget.js",
    );
  });
});
