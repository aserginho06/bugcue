import type { Report } from "../types";

export function mergeReports(current: Report[], incoming: Report[]) {
  const values = new Map(current.map((report) => [report.id, report]));
  for (const report of incoming) values.set(report.id, report);
  return [...values.values()];
}
