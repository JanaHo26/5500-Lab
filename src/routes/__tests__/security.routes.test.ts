/**
 * Security regression tests (Lab 10). Each block replays an attack from the
 * audit in docs/security-audit.md against the real Express app; before the
 * remediation every one of these succeeded or crashed the server with a 500.
 */
import request from "supertest";
import jwt from "jsonwebtoken";
import app from "../../app";
import { createResource } from "../../services/resource.service";
import { bearer } from "../../test/auth";
import { getJwtSecret } from "../../services/token.service";

const START = "2027-01-01T09:00:00.000Z";
const END = "2027-01-01T10:00:00.000Z";

let resourceId: string;

beforeEach(async () => {
  const room = await createResource({
    name: "Room 101",
    type: "ROOM",
    location: "Snell Library",
  });
  resourceId = room.id;
});

async function bookAs(userId: string): Promise<string> {
  const res = await request(app)
    .post("/api/v1/reservations")
    .set("Authorization", bearer(userId))
    .send({ resourceId, startTime: START, endTime: END })
    .expect(201);
  return res.body.id as string;
}

function base64url(value: object): string {
  return Buffer.from(JSON.stringify(value)).toString("base64url");
}

describe("V1 Broken Access Control: authentication is required", () => {
  it.each([
    ["POST", "/api/v1/reservations"],
    ["PATCH", "/api/v1/reservations/6b0e57b5fe829e159d506e75/cancel"],
    ["GET", "/api/v1/reservations/user/alice"],
  ])("%s %s without a token returns 401", async (method, url) => {
    const res = await request(app)[method.toLowerCase() as "get"](url);
    expect(res.status).toBe(401);
    expect(res.body.code).toBe("UNAUTHORIZED");
    expect(res.headers["www-authenticate"]).toMatch(/^Bearer/);
  });

  it("keeps the resource catalog and health check public", async () => {
    await request(app).get("/api/v1/resources").expect(200);
    await request(app).get("/api/v1/health").expect(200);
  });
});

describe("V1 Broken Access Control: tokens are verified strictly", () => {
  const now = Math.floor(Date.now() / 1000);
  const claims = { sub: "mallory", iss: "campushub", aud: "campushub-api" };

  async function callWith(authorization: string): Promise<request.Response> {
    return request(app)
      .get("/api/v1/reservations/user/mallory")
      .set("Authorization", authorization);
  }

  it.each([
    ["no Bearer scheme", () => "Basic bWFsbG9yeTpwdw=="],
    ["an empty Bearer token", () => "Bearer "],
    ["a token that isn't a JWT", () => "Bearer not-a-jwt"],
    [
      'an unsigned "alg: none" token',
      () =>
        `Bearer ${base64url({ alg: "none", typ: "JWT" })}.${base64url({ ...claims, exp: now + 60 })}.`,
    ],
    [
      "a token signed with another secret",
      () =>
        `Bearer ${jwt.sign(claims, "attacker-controlled-secret-that-is-long-enough", { expiresIn: "1h" })}`,
    ],
    [
      "a token from another issuer",
      () =>
        `Bearer ${jwt.sign({ ...claims, iss: "evil" }, getJwtSecret(), { expiresIn: "1h" })}`,
    ],
    [
      "a token for another audience",
      () =>
        `Bearer ${jwt.sign({ ...claims, aud: "other-api" }, getJwtSecret(), { expiresIn: "1h" })}`,
    ],
    [
      "a token whose subject is an object",
      () =>
        `Bearer ${jwt.sign({ ...claims, sub: undefined, uid: { $ne: null } }, getJwtSecret(), { expiresIn: "1h" })}`,
    ],
  ])("rejects %s with 401", async (_label, makeHeader) => {
    const res = await callWith(makeHeader());
    expect(res.status).toBe(401);
  });

  it("rejects an expired token with a clear message", async () => {
    const expired = jwt.sign({ ...claims, exp: now - 60 }, getJwtSecret());
    const res = await callWith(`Bearer ${expired}`);
    expect(res.status).toBe(401);
    expect(res.body.message).toBe("Access token has expired.");
  });

  it("accepts a valid token for the right user", async () => {
    const res = await callWith(bearer("mallory"));
    expect(res.status).toBe(200);
  });
});

describe("V2 IDOR: users can only touch their own reservations", () => {
  it("returns 403 when cancelling someone else's reservation, and it stays active", async () => {
    const aliceBooking = await bookAs("alice");

    const res = await request(app)
      .patch(`/api/v1/reservations/${aliceBooking}/cancel`)
      .set("Authorization", bearer("mallory"));
    expect(res.status).toBe(403);
    expect(res.body.code).toBe("FORBIDDEN");

    const alice = await request(app)
      .get("/api/v1/reservations/user/alice")
      .set("Authorization", bearer("alice"));
    expect(alice.body).toHaveLength(1);
    expect(alice.body[0].status).toBe("PENDING");
  });

  it("still lets the owner cancel their own reservation", async () => {
    const aliceBooking = await bookAs("alice");
    const res = await request(app)
      .patch(`/api/v1/reservations/${aliceBooking}/cancel`)
      .set("Authorization", bearer("alice"));
    expect(res.status).toBe(200);
    expect(res.body.status).toBe("CANCELLED");
  });

  it("returns 404 (not 500) when cancelling with a malformed id", async () => {
    const res = await request(app)
      .patch("/api/v1/reservations/not-an-id/cancel")
      .set("Authorization", bearer("alice"));
    expect(res.status).toBe(404);
  });

  it("returns 403 when listing someone else's reservations", async () => {
    await bookAs("alice");
    const res = await request(app)
      .get("/api/v1/reservations/user/alice")
      .set("Authorization", bearer("mallory"));
    expect(res.status).toBe(403);
  });
});

describe("V3 Mass assignment / spoofing: the owner comes from the token", () => {
  it("returns 403 when the body names a different userId", async () => {
    const res = await request(app)
      .post("/api/v1/reservations")
      .set("Authorization", bearer("mallory"))
      .send({ resourceId, userId: "alice", startTime: START, endTime: END });
    expect(res.status).toBe(403);
  });

  it("books for the token's user when the body leaves userId out", async () => {
    const res = await request(app)
      .post("/api/v1/reservations")
      .set("Authorization", bearer("alice"))
      .send({ resourceId, startTime: START, endTime: END });
    expect(res.status).toBe(201);
    expect(res.body.userId).toBe("alice");
  });

  it("rejects fields that aren't part of the API (e.g. status)", async () => {
    const res = await request(app)
      .post("/api/v1/reservations")
      .set("Authorization", bearer("alice"))
      .send({
        resourceId,
        startTime: START,
        endTime: END,
        status: "CONFIRMED",
      });
    expect(res.status).toBe(400);
    expect(res.body.message).toBe('Unexpected field "status".');
  });
});

describe("V4 NoSQL injection: operators and non-strings never reach Mongoose", () => {
  it.each([
    ["userId", { $ne: null }],
    ["resourceId", { $gt: "" }],
    ["startTime", { $gt: "" }],
  ])("returns 400 for an operator object in %s", async (field, payload) => {
    const body = {
      resourceId,
      startTime: START,
      endTime: END,
      [field]: payload,
    };
    const res = await request(app)
      .post("/api/v1/reservations")
      .set("Authorization", bearer("mallory"))
      .send(body);
    expect(res.status).toBe(400);
    expect(res.body.code).toBe("VALIDATION_ERROR");
  });

  it("returns 400 for a non-string value (array) in a string field", async () => {
    const res = await request(app)
      .post("/api/v1/reservations")
      .set("Authorization", bearer("mallory"))
      .send({ resourceId: [resourceId], startTime: START, endTime: END });
    expect(res.status).toBe(400);
    expect(res.body.message).toBe('"resourceId" must be a string.');
  });

  it("returns 400 for an over-long string", async () => {
    const res = await request(app)
      .post("/api/v1/reservations")
      .set("Authorization", bearer("mallory"))
      .send({ resourceId: "a".repeat(65), startTime: START, endTime: END });
    expect(res.status).toBe(400);
  });

  it.each([
    "/api/v1/resources?type[$ne]=X",
    "/api/v1/resources?$where=1",
    "/api/v1/resources?a.b=1",
  ])("returns 400 for operator-looking query keys: %s", async (url) => {
    const res = await request(app).get(url);
    expect(res.status).toBe(400);
  });

  it.each([
    '{"__proto__": {"isAdmin": true}}',
    '{"constructor": {"prototype": {}}}',
  ])("returns 400 for prototype-pollution keys: %s", async (raw) => {
    const res = await request(app)
      .post("/api/v1/reservations")
      .set("Authorization", bearer("mallory"))
      .set("Content-Type", "application/json")
      .send(raw);
    expect(res.status).toBe(400);
    expect(({} as Record<string, unknown>).isAdmin).toBeUndefined();
  });

  it("returns 400 for operator keys hidden deep inside arrays", async () => {
    const res = await request(app)
      .post("/api/v1/reservations")
      .set("Authorization", bearer("mallory"))
      .send({
        resourceId,
        startTime: START,
        endTime: END,
        extra: [[{ $gt: 1 }]],
      });
    expect(res.status).toBe(400);
  });

  it("returns 400 for absurdly deep nesting", async () => {
    let deep: object = { leaf: 1 };
    for (let i = 0; i < 20; i++) deep = { n: deep };
    const res = await request(app)
      .post("/api/v1/reservations")
      .set("Authorization", bearer("mallory"))
      .send({ deep });
    expect(res.status).toBe(400);
  });

  it("returns 400 when the JSON body is an array", async () => {
    const res = await request(app)
      .post("/api/v1/reservations")
      .set("Authorization", bearer("mallory"))
      .send([{ resourceId }]);
    expect(res.status).toBe(400);
    expect(res.body.message).toBe("Request body must be a JSON object.");
  });
});

describe("V5 HTTP parameter pollution", () => {
  it.each([
    "/api/v1/resources?type=ROOM&type=LAB",
    "/api/v1/resources?isAvailable=true&isAvailable=false",
  ])("returns 400 (not 500) for repeated query params: %s", async (url) => {
    const res = await request(app).get(url);
    expect(res.status).toBe(400);
    expect(res.body.message).toMatch(/must be given once/);
  });
});

describe("V6 Error handling: bad bodies are client errors, not crashes", () => {
  it("returns 400 for malformed JSON", async () => {
    const res = await request(app)
      .post("/api/v1/reservations")
      .set("Authorization", bearer("mallory"))
      .set("Content-Type", "application/json")
      .send('{"resourceId": ');
    expect(res.status).toBe(400);
    expect(res.body).toEqual({
      code: "BAD_REQUEST",
      message: "Request body is not valid JSON.",
    });
  });

  it("returns 413 for a body over the 10kb limit", async () => {
    const res = await request(app)
      .post("/api/v1/reservations")
      .set("Authorization", bearer("mallory"))
      .send({ pad: "x".repeat(20_000) });
    expect(res.status).toBe(413);
    expect(res.body.code).toBe("PAYLOAD_TOO_LARGE");
  });

  it("returns a generic 400 for other body-parser errors (bad charset)", async () => {
    const res = await request(app)
      .post("/api/v1/reservations")
      .set("Authorization", bearer("mallory"))
      .set("Content-Type", "application/json; charset=klingon")
      .send("{}");
    expect(res.status).toBe(415);
    expect(res.body).toEqual({ code: "BAD_REQUEST", message: "Bad request." });
  });
});

describe("V7 Security headers", () => {
  it("hides X-Powered-By and sends hardening headers", async () => {
    const res = await request(app).get("/api/v1/health");
    expect(res.headers["x-powered-by"]).toBeUndefined();
    expect(res.headers["x-content-type-options"]).toBe("nosniff");
    expect(res.headers["x-frame-options"]).toBe("DENY");
    expect(res.headers["content-security-policy"]).toContain(
      "default-src 'none'",
    );
  });
});
