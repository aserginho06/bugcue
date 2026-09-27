import { describe, expect, it } from "vitest";
import type { Report, Status } from "../types";
import { activeReports, isOpenStatus } from "./reportStats";

const report = (status: Status) => ({ status }) as Report;

describe("active report statistics", () => {
  it("does not count closed or resolved reports as active", () => {
    expect(
      activeReports([
        report("New"),
        report("Investigating"),
        report("Fixed"),
        report("Closed"),
      ]),
    ).toHaveLength(2);
  });

  it("counts a reopened report as active again", () => {
    expect(isOpenStatus("Closed")).toBe(false);
    expect(isOpenStatus("New")).toBe(true);
    expect(isOpenStatus("Investigating")).toBe(true);
  });
});
