/**
 * Gmail access seam for verification. Workstream J owns Google OAuth; this
 * module only holds the loader J registers. No import of J's files here.
 */

export type GmailVerificationAccess = {
  accountEmail: string;
  accessToken: string;
  /** OAuth scopes granted to the token. When absent, scope is not checked. */
  scopes?: readonly string[];
};

/** Returns the company's Gmail access for one connection, or null when not connected. */
export type GmailAccessLoader = (
  tenantId: string,
  connectionKey: string,
) => Promise<GmailVerificationAccess | null>;

let registeredLoader: GmailAccessLoader | null = null;

/** Called once by the Gmail module at server start. Replaces any previous loader. */
export function registerGmailAccessLoader(loader: GmailAccessLoader | null): void {
  registeredLoader = loader;
}

export function getRegisteredGmailAccessLoader(): GmailAccessLoader | null {
  return registeredLoader;
}
