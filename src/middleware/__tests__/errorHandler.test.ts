import { Request, Response } from "express";
import { errorHandler } from "../errorHandler";

function fakeRes(): Response {
  const res = { status: jest.fn(), json: jest.fn() };
  res.status.mockReturnValue(res);
  return res as unknown as Response;
}

describe("errorHandler — unexpected errors", () => {
  it.each([
    new Error("db exploded: secret connection string"),
    "a thrown string",
  ])("answers a generic 500 without leaking the message (%s)", (thrown) => {
    const log = jest.spyOn(console, "error").mockImplementation(() => {});
    const res = fakeRes();

    errorHandler(thrown, {} as Request, res, jest.fn());

    expect(res.status).toHaveBeenCalledWith(500);
    expect(res.json).toHaveBeenCalledWith({
      code: "INTERNAL_ERROR",
      message: "Internal server error",
    });
    log.mockRestore();
  });
});
