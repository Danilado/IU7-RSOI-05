import test from "node:test";
import assert from "node:assert/strict";
import { generateKeyPairSync, sign } from "node:crypto";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const { createAuthenticator, currentIdentity } = require("../shared/auth");
const { publicKey, privateKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
const otherKey = generateKeyPairSync("rsa", { modulusLength: 2048 }).privateKey;
const issuer = "https://auth.example/application/o/rsoi05/";
const audience = "rsoi05-client";
const jwks = { keys: [{ ...publicKey.export({ format: "jwk" }), kid: "test-key", alg: "RS256" }] };
const authenticate = createAuthenticator({ issuer, audience, jwks });
const now = Math.floor(Date.now() / 1000);

function token(claims: Record<string, unknown> = {}, header: Record<string, unknown> = {}, key = privateKey) {
  const encode = (value: unknown) => Buffer.from(JSON.stringify(value)).toString("base64url");
  const input = encode({ alg: "RS256", kid: "test-key", ...header }) + "." +
    encode({ iss: issuer, aud: audience, sub: "alice", exp: now + 300, ...claims });
  return input + "." + sign("RSA-SHA256", Buffer.from(input), key).toString("base64url");
}

function request(authorization?: string, path = "/api/v1/rating") {
  let status: number | undefined;
  let body: unknown;
  let identity: unknown;
  let forwarded = false;
  const response = {
    set() {},
    status(value: number) { status = value; return this; },
    json(value: unknown) { body = value; },
  };
  authenticate({ path, get: () => authorization }, response, () => {
    forwarded = true;
    if (!path.endsWith("callback") && !path.endsWith("authorize")) identity = currentIdentity();
  });
  return { status, body, identity, forwarded };
}

test("valid JWT identifies the subject and preserves the bearer token", () => {
  const jwt = token();
  assert.deepEqual(request("Bearer " + jwt).identity, { subject: "alice", authorization: "Bearer " + jwt });
  assert.throws(() => currentIdentity(), /context required/);
});

const invalid = [
  ["missing token", undefined],
  ["malformed token", "Bearer invalid"],
  ["expired token", "Bearer " + token({ exp: now - 1 })],
  ["missing expiration", "Bearer " + token({ exp: undefined })],
  ["wrong issuer", "Bearer " + token({ iss: "https://attacker.example" })],
  ["wrong audience", "Bearer " + token({ aud: "another-service" })],
  ["empty subject", "Bearer " + token({ sub: "" })],
  ["missing subject", "Bearer " + token({ sub: undefined })],
  ["future nbf", "Bearer " + token({ nbf: now + 300 })],
  ["invalid signature", "Bearer " + token({}, {}, otherKey)],
  ["unknown kid", "Bearer " + token({}, { kid: "unknown" })],
  ["algorithm substitution", "Bearer " + token({}, { alg: "HS256" })],
  ["unsigned algorithm", "Bearer " + token({}, { alg: "none" })],
  ["critical extension", "Bearer " + token({}, { crit: ["custom"] })],
  ["unencoded payload extension", "Bearer " + token({}, { b64: false })],
] as const;

for (const [name, authorization] of invalid) {
  test(name + " returns 401", () => {
    const result = request(authorization);
    assert.equal(result.status, 401);
    assert.equal(result.forwarded, false);
    assert.deepEqual(result.body, { message: "Unauthorized" });
  });
}

test("audience arrays are supported", () => {
  assert.equal(request("Bearer " + token({ aud: ["other", audience] })).forwarded, true);
});

test("internal endpoints require a token", () => {
  assert.equal(request(undefined, "/internal/reservations").status, 401);
});

test("only the exact authorize and callback paths are exempt", () => {
  assert.equal(request(undefined, "/api/v1/authorize").forwarded, true);
  assert.equal(request(undefined, "/api/v1/callback").forwarded, true);
  assert.equal(request(undefined, "/api/v1/callback/other").status, 401);
});

test("concurrent async requests keep separate identities", async () => {
  const operation = (subject: string, delay: number) => new Promise<string>((resolve) => {
    authenticate({ path: "/api/v1/rating", get: () => "Bearer " + token({ sub: subject }) },
      { set() {}, status() { throw new Error("Unexpected rejection"); } },
      () => setTimeout(() => resolve(currentIdentity().subject), delay));
  });
  assert.deepEqual(await Promise.all([operation("alice", 10), operation("bob", 0)]), ["alice", "bob"]);
});
