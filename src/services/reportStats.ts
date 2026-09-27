import type { Report, Status } from "../types";

export function isOpenStatus(status: Status) {
  return status !== "Fixed" && status !== "Closed";
}

export function activeReports(reports: Report[]) {
  return reports.filter((report) => isOpenStatus(report.status));
}
