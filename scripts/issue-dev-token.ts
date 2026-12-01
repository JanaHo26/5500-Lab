/**
 * Prints a signed access token for local development, since CampusHub has no
 * login flow yet. Usage:
 *
 *   npm run token -- user-456
 *
 * Put the output in client/.env.local as VITE_API_TOKEN=<token>.
 * Signs with JWT_SECRET from .env, so the backend will accept it.
 */
import dotenv from "dotenv";
import { signAccessToken } from "../src/services/token.service";

dotenv.config({ quiet: true });

if (process.env.NODE_ENV === "production") {
  console.error("Refusing to mint dev tokens with NODE_ENV=production.");
  process.exit(1);
}

const userId = process.argv[2] ?? "user-456";
try {
  console.log(signAccessToken(userId, { expiresIn: "8h" }));
} catch (error: unknown) {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
}
