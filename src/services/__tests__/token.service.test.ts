import {
  getJwtSecret,
  signAccessToken,
  verifyAccessToken,
} from "../token.service";
import { UnauthorizedError } from "../../errors/AppError";

describe("token.service", () => {
  const original = process.env.JWT_SECRET;
  afterEach(() => {
    process.env.JWT_SECRET = original;
  });

  it("round-trips a signed token to the same user", () => {
    expect(verifyAccessToken(signAccessToken("user-456"))).toEqual({
      id: "user-456",
    });
  });

  it.each<[string, () => void]>([
    ["missing", () => delete process.env.JWT_SECRET],
    ["empty", () => (process.env.JWT_SECRET = "")],
    ["too short", () => (process.env.JWT_SECRET = "too-short")],
  ])("refuses to sign or verify with a %s JWT_SECRET", (_label, configure) => {
    configure();
    expect(() => getJwtSecret()).toThrow(/at least 32 characters/);
    expect(() => signAccessToken("user-456")).toThrow();
  });

  it.each(["", "a b", "x".repeat(65), "../etc/passwd", "user$ne"])(
    "refuses to sign for an invalid user id %j",
    (userId) => {
      expect(() => signAccessToken(userId)).toThrow(/userId must be/);
    },
  );

  it("rejects a token signed with a different secret", () => {
    const token = signAccessToken("user-456", {
      secret: "a-different-secret-that-is-at-least-32-chars",
    });
    expect(() => verifyAccessToken(token)).toThrow(UnauthorizedError);
  });
});
