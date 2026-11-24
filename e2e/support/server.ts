/**
 * Test-only API server for the Playwright suite.
 *
 * Starts the real Express app from src/app.ts against an in-memory MongoDB
 * seeded with fixed resources, so E2E runs never touch the database in .env
 * and always start from the same data. playwright.config.ts boots this before
 * the tests; it is never imported by the production app.
 */
import mongoose from "mongoose";
import { MongoMemoryServer } from "mongodb-memory-server";
import app from "../../src/app";
import { Resource } from "../../src/models/Resource.model";
import { Reservation } from "../../src/models/Reservation.model";
import { ResourceInput } from "../../src/types/resource";

const PORT = Number(process.env.E2E_API_PORT) || 3100;

// the names the Gherkin scenarios refer to
export const SEED_RESOURCES: ResourceInput[] = [
  { name: "Study Room 302", type: "ROOM", location: "Snell Library" },
  { name: "Group Room 105", type: "ROOM", location: "Snell Library" },
  { name: "3D Printer A", type: "EQUIPMENT", location: "Makerspace" },
  {
    name: "Projector 9",
    type: "EQUIPMENT",
    location: "Richards Hall",
    isAvailable: false,
  },
  { name: "Wet Lab B", type: "LAB", location: "ISEC" },
];

async function resetData(): Promise<void> {
  await Reservation.deleteMany({});
  await Resource.deleteMany({});
  await Resource.insertMany(SEED_RESOURCES);
}

async function main(): Promise<void> {
  // E2E_MONGODB_URI points at an existing throwaway MongoDB instead (e.g. when
  // the memory server binary can't be downloaded); it gets wiped and reseeded
  const mongoServer = process.env.E2E_MONGODB_URI
    ? null
    : await MongoMemoryServer.create();
  await mongoose.connect(process.env.E2E_MONGODB_URI ?? mongoServer!.getUri());
  await resetData();

  // test-only hook: each Playwright test calls this so it starts from the
  // seed data. It lives here, not in src/, so it never ships with the app.
  app.post("/api/__e2e__/reset", async (_req, res) => {
    await resetData();
    res.status(204).end();
  });

  const server = app.listen(PORT, () => {
    console.log(`E2E API listening on http://localhost:${PORT}`);
  });

  async function shutdown(): Promise<void> {
    server.close();
    await mongoose.disconnect();
    await mongoServer?.stop();
    process.exit(0);
  }
  process.on("SIGINT", () => void shutdown());
  process.on("SIGTERM", () => void shutdown());
}

main().catch((error: unknown) => {
  console.error("E2E API failed to start:", error);
  process.exit(1);
});
