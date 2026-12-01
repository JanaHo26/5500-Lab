import { signAccessToken } from "../services/token.service";

/** `Authorization` header value for a test request made as `userId`. */
export function bearer(userId: string): string {
  return `Bearer ${signAccessToken(userId)}`;
}
