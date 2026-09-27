import type { DatabaseAdapter } from "./db/adapter.js";

export const demoPublicKey = "pk_demo_bugcue";

export async function ensureDemoProject(
  database: DatabaseAdapter,
  appOrigin: string,
) {
  const createdAt = new Date();
  await database.ensureDemoProject(
    {
      id: "usr_bugcue_demo",
      name: "BugCue Demo",
      email: "demo@internal.invalid",
      passwordHash:
        "$2b$12$0FH395xY8zVvk9Px0dHLZ.ZIA6QjsfxEj23o3DFBcC/7koRljnGcq",
      emailVerifiedAt: null,
      createdAt,
    },
    {
      id: "prj_bugcue_demo",
      ownerId: "usr_bugcue_demo",
      name: "BugCue Interactive Demo",
      url: `${appOrigin}/demo`,
      publicKey: demoPublicKey,
      language: "en",
      position: "bottom-right",
      color: "#7c5cff",
      collectConsole: true,
      collectNetwork: true,
      active: true,
      createdAt,
    },
  );
}
