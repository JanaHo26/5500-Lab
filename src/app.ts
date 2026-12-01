import { webcrypto } from "crypto";

// node 18 doesn't have the global crypto object that mongoose needs, so we add it here
if (typeof globalThis.crypto === "undefined") {
  (globalThis as unknown as { crypto?: typeof webcrypto }).crypto = webcrypto;
}

import express, { Express } from "express";
import dotenv from "dotenv";
import healthRoutes from "./routes/health.routes";
import resourceRoutes from "./routes/resource.routes";
import reservationRoutes from "./routes/reservation.routes";
import { errorHandler } from "./middleware/errorHandler";
import { sanitizeRequest } from "./middleware/sanitize";
import { securityHeaders } from "./middleware/securityHeaders";
import { getJwtSecret } from "./services/token.service";
import { connectDB } from "./config/db";

dotenv.config();

const app: Express = express();
const PORT: number = Number(process.env.PORT) || 3000;

// don't advertise the framework (fingerprinting)
app.disable("x-powered-by");
app.use(securityHeaders);
// reservation bodies are tiny; a small limit blunts oversized-payload DoS
app.use(express.json({ limit: "10kb" }));
app.use(sanitizeRequest);

app.use("/api/v1", healthRoutes);
app.use("/api/v1", resourceRoutes);
app.use("/api/v1", reservationRoutes);

// Centralized error handler — must be registered last.
app.use(errorHandler);

async function startServer(): Promise<void> {
  // fail fast on a missing or weak secret instead of on the first request
  getJwtSecret();
  await connectDB();

  app.listen(PORT, () => {
    console.log(`CampusHub backend listening on port ${PORT}`);
  });
}

// only start listening when run directly (npm run dev / start), so tests can
// import the app without opening a port or connecting to the real database
if (require.main === module) {
  startServer().catch((error) => {
    console.error("Failed to start server:", error);
    process.exit(1);
  });
}

export default app;
