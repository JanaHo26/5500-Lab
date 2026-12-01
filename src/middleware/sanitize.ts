import { Request, Response, NextFunction } from "express";
import { ValidationError } from "../errors/AppError";

/**
 * Input sanitization (OWASP A03 Injection, A08 prototype pollution, HPP).
 *
 * MongoDB treats keys starting with "$" as query operators ({"$ne": null}
 * matches everything) and "." as a path into nested fields. Keys that merely
 * contain "$" are rejected too: with qs-style parsing "type[$ne]=x" turns into
 * {type: {$ne: "x"}}. Keys like
 * "__proto__" can pollute Object.prototype. Requests carrying any of these
 * anywhere in body, query or params are rejected with 400.
 *
 * Rejecting instead of silently stripping is deliberate: a stripped request
 * can still run with a meaning the client didn't intend, and Express 5's
 * req.query is read-only anyway, so libraries that strip in place
 * (express-mongo-sanitize) don't work with it.
 */

const FORBIDDEN_KEYS = new Set(["__proto__", "constructor", "prototype"]);
const MAX_DEPTH = 10;

function isUnsafeKey(key: string): boolean {
  return key.includes("$") || key.includes(".") || FORBIDDEN_KEYS.has(key);
}

function findUnsafeKey(value: unknown, depth = 0): string | null {
  if (depth > MAX_DEPTH) return "(nested too deeply)";
  if (Array.isArray(value)) {
    for (const item of value) {
      const found = findUnsafeKey(item, depth + 1);
      if (found) return found;
    }
    return null;
  }
  if (value !== null && typeof value === "object") {
    for (const [key, child] of Object.entries(value)) {
      if (isUnsafeKey(key)) return key;
      const found = findUnsafeKey(child, depth + 1);
      if (found) return found;
    }
  }
  return null;
}

/** Global: blocks operator/prototype keys and repeated query parameters. */
export function sanitizeRequest(
  req: Request,
  _res: Response,
  next: NextFunction,
): void {
  for (const source of [req.body, req.query, req.params]) {
    const bad = findUnsafeKey(source);
    if (bad) {
      throw new ValidationError(`Request contains a disallowed key: "${bad}".`);
    }
  }

  // HTTP parameter pollution: ?type=ROOM&type=LAB arrives as an array and
  // used to crash the service (type.trim is not a function). No endpoint
  // takes repeated query params, so each must be one plain string.
  for (const [key, value] of Object.entries(req.query)) {
    if (typeof value !== "string") {
      throw new ValidationError(`Query parameter "${key}" must be given once.`);
    }
  }
  next();
}

export interface FieldRule {
  type: "string";
  required: boolean;
  maxLength: number;
}

export type BodySchema = Record<string, FieldRule>;

/**
 * Per-route allowlist for JSON bodies (OWASP A04 mass assignment): only the
 * listed fields are accepted, each must be a string of bounded length, and
 * anything else is rejected before it reaches a service or a Mongoose query.
 */
export function validateBody(schema: BodySchema) {
  const allowed = new Set(Object.keys(schema));

  return (req: Request, _res: Response, next: NextFunction): void => {
    const body: unknown = req.body ?? {};
    if (body === null || typeof body !== "object" || Array.isArray(body)) {
      throw new ValidationError("Request body must be a JSON object.");
    }

    const fields = new Map(Object.entries(body));
    for (const key of fields.keys()) {
      if (!allowed.has(key)) {
        throw new ValidationError(`Unexpected field "${key}".`);
      }
    }

    for (const [name, rule] of Object.entries(schema)) {
      const value = fields.get(name);
      if (value === undefined) {
        if (rule.required) {
          throw new ValidationError(`"${name}" is required.`);
        }
        continue;
      }
      if (typeof value !== rule.type) {
        throw new ValidationError(`"${name}" must be a ${rule.type}.`);
      }
      if ((value as string).length > rule.maxLength) {
        throw new ValidationError(
          `"${name}" must be at most ${rule.maxLength} characters.`,
        );
      }
    }
    next();
  };
}
