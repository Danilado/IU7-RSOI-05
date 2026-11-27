import type { RequestHandler } from "express";

export interface Identity {
  readonly subject: string;
  readonly authorization: string;
}

export function createAuthenticator(options: {
  issuer: string;
  audience: string;
  jwks: { keys: Array<Record<string, unknown>> };
}): RequestHandler;
export function authenticateFromEnvironment(): RequestHandler;
export function currentIdentity(): Identity;
