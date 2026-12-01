import { signAccessToken } from "../../src/services/token.service";

// test-only signing key shared by the E2E API server and the token it hands
// the React app; never used outside the Playwright run
export const E2E_JWT_SECRET = "e2e-only-jwt-secret-not-for-real-use-0123456789";

export function e2eToken(userId: string): string {
  return signAccessToken(userId, { secret: E2E_JWT_SECRET, expiresIn: "2h" });
}

export function e2eAuthHeader(userId: string): Record<string, string> {
  return { Authorization: `Bearer ${e2eToken(userId)}` };
}
