import { Request, Response, NextFunction } from "express";
import "../types/auth";
import { AuthUser } from "../types/auth";
import { verifyAccessToken } from "../services/token.service";
import { getReservationOwnerId } from "../services/reservation.service";
import {
  ForbiddenError,
  UnauthorizedError,
} from "../errors/AppError";

/**
 * Authentication: requires `Authorization: Bearer <JWT>` and puts the verified
 * caller on req.user. Every route that reads or changes a user's data runs
 * this first (OWASP A07 Identification & Authentication Failures).
 */
export function requireAuth(
  req: Request,
  res: Response,
  next: NextFunction,
): void {
  const header = req.headers.authorization;
  const match =
    typeof header === "string" ? /^Bearer (\S+)$/.exec(header) : null;

  if (!match) {
    res.setHeader("WWW-Authenticate", 'Bearer realm="campushub"');
    throw new UnauthorizedError("Missing or malformed Authorization header.");
  }

  try {
    req.user = verifyAccessToken(match[1]);
  } catch (error: unknown) {
    res.setHeader(
      "WWW-Authenticate",
      'Bearer realm="campushub", error="invalid_token"',
    );
    throw error;
  }
  next();
}

/** The caller set by requireAuth; throws if a route forgot to run it. */
export function currentUser(req: Request): AuthUser {
  if (!req.user) {
    throw new UnauthorizedError("Authentication required.");
  }
  return req.user;
}

/**
 * Authorization for /reservations/user/:userId: the URL's user must be the
 * caller. Stops one student reading another's reservations (IDOR, OWASP A01).
 */
export function requireSelf(
  req: Request,
  _res: Response,
  next: NextFunction,
): void {
  const caller = currentUser(req);
  if (req.params.userId !== caller.id) {
    throw new ForbiddenError("You can only access your own reservations.");
  }
  next();
}

/**
 * Authorization for /reservations/:id routes: the token's user id must match
 * the reservation's owner before the controller runs, so a student can only
 * cancel their own booking (IDOR, OWASP A01).
 */
export async function requireReservationOwner(
  req: Request,
  _res: Response,
  next: NextFunction,
): Promise<void> {
  const caller = currentUser(req);

  // the lookup lives in the service layer (the only layer that talks to the
  // database); it throws 404 for a malformed or unknown id
  const ownerId = await getReservationOwnerId(String(req.params.id));

  if (ownerId !== caller.id) {
    throw new ForbiddenError("You can only cancel your own reservations.");
  }
  next();
}
