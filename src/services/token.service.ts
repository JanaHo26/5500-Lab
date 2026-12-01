import jwt, { JwtPayload } from "jsonwebtoken";
import { AuthUser } from "../types/auth";
import { UnauthorizedError } from "../errors/AppError";

// Only HS256 is accepted on verify. That blocks "alg: none" tokens and
// algorithm-confusion attacks where a token picks its own algorithm.
const ALGORITHM = "HS256";
const ISSUER = "campushub";
const AUDIENCE = "campushub-api";
const MIN_SECRET_LENGTH = 32;
// user ids are short opaque strings like "user-456"
const USER_ID_PATTERN = /^[A-Za-z0-9_-]{1,64}$/;

/** Reads JWT_SECRET and refuses a missing or weak one instead of signing with it. */
export function getJwtSecret(): string {
  const secret = process.env.JWT_SECRET;
  if (!secret || secret.length < MIN_SECRET_LENGTH) {
    throw new Error(
      `JWT_SECRET must be set to at least ${MIN_SECRET_LENGTH} characters.`,
    );
  }
  return secret;
}

export function isValidUserId(value: unknown): value is string {
  return typeof value === "string" && USER_ID_PATTERN.test(value);
}

export interface SignOptions {
  /** e.g. "1h", "8h"; defaults to 1 hour */
  expiresIn?: jwt.SignOptions["expiresIn"];
  /** defaults to JWT_SECRET */
  secret?: string;
}

export function signAccessToken(
  userId: string,
  options: SignOptions = {},
): string {
  if (!isValidUserId(userId)) {
    throw new Error("userId must be 1-64 letters, digits, '-' or '_'.");
  }
  return jwt.sign({}, options.secret ?? getJwtSecret(), {
    algorithm: ALGORITHM,
    subject: userId,
    issuer: ISSUER,
    audience: AUDIENCE,
    expiresIn: options.expiresIn ?? "1h",
  });
}

export function verifyAccessToken(token: string): AuthUser {
  const secret = getJwtSecret();
  let payload: string | JwtPayload;
  try {
    payload = jwt.verify(token, secret, {
      algorithms: [ALGORITHM],
      issuer: ISSUER,
      audience: AUDIENCE,
    });
  } catch (error: unknown) {
    if (error instanceof jwt.TokenExpiredError) {
      throw new UnauthorizedError("Access token has expired.");
    }
    throw new UnauthorizedError("Invalid access token.");
  }

  const subject = typeof payload === "string" ? undefined : payload.sub;
  if (!isValidUserId(subject)) {
    throw new UnauthorizedError("Invalid access token.");
  }
  return { id: subject };
}
