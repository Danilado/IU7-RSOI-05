const { AsyncLocalStorage } = require("node:async_hooks");
const { createPublicKey, verify } = require("node:crypto");
const { readFileSync } = require("node:fs");

const context = new AsyncLocalStorage();

function createAuthenticator({ issuer, audience, jwks }) {
  if (!issuer || !audience || !Array.isArray(jwks?.keys)) {
    throw new Error("OIDC issuer, audience and a JWKS key set are required");
  }
  const keys = new Map();
  for (const jwk of jwks.keys) {
    if (jwk.kty !== "RSA" || (jwk.use && jwk.use !== "sig") ||
        (jwk.alg && jwk.alg !== "RS256")) continue;
    if (typeof jwk.kid !== "string" || !jwk.kid || keys.has(jwk.kid)) {
      throw new Error("JWKS signing keys must have unique nonempty kid values");
    }
    keys.set(jwk.kid, createPublicKey({ key: jwk, format: "jwk" }));
  }
  if (!keys.size) throw new Error("JWKS must contain at least one RS256 signing key");

  return function authenticate(request, response, next) {
    if (["/api/v1/authorize", "/api/v1/callback"].includes(request.path)) {
      return next();
    }
    let identity;
    try {
      const authorization = request.get("Authorization");
      const token = /^Bearer ([A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+)$/i
        .exec(authorization ?? "")?.[1];
      if (!token) throw new Error("Bearer token required");
      const [encodedHeader, encodedPayload, encodedSignature] = token.split(".");
      const header = JSON.parse(Buffer.from(encodedHeader, "base64url").toString("utf8"));
      const payload = JSON.parse(Buffer.from(encodedPayload, "base64url").toString("utf8"));
      if (header.alg !== "RS256" || header.crit !== undefined || header.b64 !== undefined) {
        throw new Error("Unsupported JWT algorithm or critical headers");
      }
      const key = keys.get(header.kid);
      if (!key || !verify("RSA-SHA256", Buffer.from(encodedHeader + "." + encodedPayload),
        key, Buffer.from(encodedSignature, "base64url"))) {
        throw new Error("Invalid JWT signature");
      }
      const now = Date.now() / 1000;
      const audiences = Array.isArray(payload.aud) ? payload.aud : [payload.aud];
      if (payload.iss !== issuer || !audiences.includes(audience) ||
          typeof payload.exp !== "number" || !Number.isFinite(payload.exp) || payload.exp <= now ||
          (payload.nbf !== undefined &&
            (typeof payload.nbf !== "number" || !Number.isFinite(payload.nbf) || payload.nbf > now)) ||
          typeof payload.sub !== "string" || !payload.sub.trim() || payload.sub.length > 80) {
        throw new Error("Invalid JWT claims");
      }
      identity = Object.freeze({ subject: payload.sub, authorization: "Bearer " + token });
    } catch {
      response.set("WWW-Authenticate", "Bearer");
      return response.status(401).json({ message: "Unauthorized" });
    }
    return context.run(identity, next);
  };
}

function authenticateFromEnvironment() {
  return createAuthenticator({
    issuer: process.env.OIDC_ISSUER,
    audience: process.env.OIDC_AUDIENCE,
    jwks: JSON.parse(readFileSync(process.env.OIDC_JWKS_FILE || "/etc/rsoi05/jwks.json", "utf8")),
  });
}

function currentIdentity() {
  const identity = context.getStore();
  if (!identity) throw new Error("Authenticated request context required");
  return identity;
}

module.exports = { createAuthenticator, authenticateFromEnvironment, currentIdentity };
