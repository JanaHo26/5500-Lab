import { Request, Response } from "express";
import { currentUser, requireSelf } from "../auth";
import { postReservation } from "../../controllers/reservation.controller";
import { UnauthorizedError } from "../../errors/AppError";

// guards against a route being wired without requireAuth in front of it
describe("auth middleware — missing requireAuth", () => {
  const noUser = {
    params: { userId: "alice" },
    body: {},
  } as unknown as Request;

  it("currentUser throws 401 when no user was authenticated", () => {
    expect(() => currentUser(noUser)).toThrow(UnauthorizedError);
  });

  it("requireSelf fails closed without an authenticated user", () => {
    const next = jest.fn();
    expect(() => requireSelf(noUser, {} as Response, next)).toThrow(
      UnauthorizedError,
    );
    expect(next).not.toHaveBeenCalled();
  });

  it("postReservation fails closed without an authenticated user", async () => {
    await expect(postReservation(noUser, {} as Response)).rejects.toThrow(
      UnauthorizedError,
    );
  });
});
