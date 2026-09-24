import type { Settings } from "../types";
import { browserStorage } from "./storage";

const settingsKey = "bugcue.settings";

export const SettingsRepository = {
  get(): Settings {
    try {
      const value = browserStorage().getItem(settingsKey);
      return value ? (JSON.parse(value) as Settings) : { language: "en" };
    } catch {
      return { language: "en" };
    }
  },
  save(value: Settings): void {
    browserStorage().setItem(settingsKey, JSON.stringify(value));
  },
};
