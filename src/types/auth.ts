// The authenticated caller, taken from a verified JWT. Never from the request
// body, query or URL, which the caller controls.
export interface AuthUser {
  id: string;
}

declare module "express-serve-static-core" {
  interface Request {
    // set by requireAuth in src/middleware/auth.ts
    user?: AuthUser;
  }
}
