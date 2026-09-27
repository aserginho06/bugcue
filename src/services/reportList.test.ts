import { describe, expect, it } from "vitest";
import type { Report } from "../types";
import { mergeReports } from "./reportList";

describe("report list refresh", () => {
  it("updates existing reports without creating duplicates", () => {
    const existing = { id: "rep_1", title: "Before" } as Report;
    const refreshed = {
      ...existing,
      title: "After",
      status: "Closed" as const,
    };
    const added = { id: "rep_2", title: "New" } as Report;
    const merged = mergeReports([existing], [refreshed, added]);
    expect(merged).toHaveLength(2);
    expect(merged.find((report) => report.id === "rep_1")).toMatchObject({
      title: "After",
      status: "Closed",
    });
  });
});
