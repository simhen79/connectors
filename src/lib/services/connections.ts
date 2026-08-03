import "server-only";

import { and, desc, eq, gt, isNull, sql } from "drizzle-orm";
import { db } from "@/lib/db";
import {
  oauthAccessToken,
  oauthClient,
  oauthConsent,
  oauthRefreshToken,
} from "@/lib/db/schema";
import { fail, ok, type Result } from "@/lib/services/result";

/**
 * One authorized application — Claude, an MCP client, anything that went
 * through `/oauth2/authorize` and was approved.
 *
 * The record that represents "this user is connected to that app" is the
 * *consent*, not the token: tokens come and go as they refresh, the consent is
 * what survives and what the next authorization is checked against.
 */
export type Connection = {
  consentId: string;
  clientId: string;
  name: string;
  uri: string | null;
  scopes: string[];
  connectedAt: string;
  updatedAt: string;
  /** Live refresh tokens — a rough proxy for "how many sessions are open". */
  activeSessions: number;
  /** When the newest still-valid credential was issued. */
  lastIssuedAt: string | null;
};

export async function listConnections(userId: string): Promise<Connection[]> {
  const rows = await db
    .select({
      consentId: oauthConsent.id,
      clientId: oauthConsent.clientId,
      scopes: oauthConsent.scopes,
      connectedAt: oauthConsent.createdAt,
      updatedAt: oauthConsent.updatedAt,
      name: oauthClient.name,
      uri: oauthClient.uri,
      activeSessions: sql<number>`(
        select count(*) from ${oauthRefreshToken}
        where ${oauthRefreshToken.clientId} = ${oauthConsent.clientId}
          and ${oauthRefreshToken.userId} = ${oauthConsent.userId}
          and ${oauthRefreshToken.revoked} is null
          and (${oauthRefreshToken.expiresAt} is null or ${oauthRefreshToken.expiresAt} > now())
      )`,
      lastIssuedAt: sql<Date | null>`(
        select max(${oauthRefreshToken.createdAt}) from ${oauthRefreshToken}
        where ${oauthRefreshToken.clientId} = ${oauthConsent.clientId}
          and ${oauthRefreshToken.userId} = ${oauthConsent.userId}
          and ${oauthRefreshToken.revoked} is null
      )`,
    })
    .from(oauthConsent)
    .innerJoin(oauthClient, eq(oauthClient.clientId, oauthConsent.clientId))
    .where(eq(oauthConsent.userId, userId))
    .orderBy(desc(oauthConsent.createdAt));

  return rows.map((row) => ({
    consentId: row.consentId,
    clientId: row.clientId,
    // A dynamically registered client may never have sent a name.
    name: row.name?.trim() || "Unnamed application",
    uri: row.uri,
    scopes: row.scopes ?? [],
    connectedAt: (row.connectedAt ?? new Date(0)).toISOString(),
    updatedAt: (row.updatedAt ?? row.connectedAt ?? new Date(0)).toISOString(),
    activeSessions: Number(row.activeSessions ?? 0),
    lastIssuedAt: row.lastIssuedAt ? new Date(row.lastIssuedAt).toISOString() : null,
  }));
}

/**
 * Disconnects an application, in the only order that is safe:
 *
 * 1. revoke its refresh tokens, so it cannot mint a replacement;
 * 2. drop its stored access tokens;
 * 3. delete the consent, so the next authorization has to ask the user again.
 *
 * What this cannot do is claw back an access token already in flight. Those are
 * signed JWTs, verified against the JWKS without touching the database, so one
 * stays valid until it expires — an hour at most. Revoking the refresh token is
 * what makes that hour the end of it rather than the start of the next one.
 */
export async function revokeConnection(
  userId: string,
  consentId: string,
): Promise<Result<{ clientId: string }>> {
  const [consent] = await db
    .select({ id: oauthConsent.id, clientId: oauthConsent.clientId })
    .from(oauthConsent)
    // Scoped to the signed-in user, so a consent id from another account
    // matches nothing.
    .where(and(eq(oauthConsent.id, consentId), eq(oauthConsent.userId, userId)))
    .limit(1);

  if (!consent) return fail("That connection no longer exists.");

  await db
    .update(oauthRefreshToken)
    .set({ revoked: new Date() })
    .where(
      and(
        eq(oauthRefreshToken.clientId, consent.clientId),
        eq(oauthRefreshToken.userId, userId),
        isNull(oauthRefreshToken.revoked),
      ),
    );

  await db
    .delete(oauthAccessToken)
    .where(
      and(
        eq(oauthAccessToken.clientId, consent.clientId),
        eq(oauthAccessToken.userId, userId),
      ),
    );

  await db.delete(oauthConsent).where(eq(oauthConsent.id, consent.id));

  return ok({ clientId: consent.clientId });
}

/** True when the user has at least one live credential for this client. */
export async function hasActiveSession(userId: string, clientId: string): Promise<boolean> {
  const [row] = await db
    .select({ id: oauthRefreshToken.id })
    .from(oauthRefreshToken)
    .where(
      and(
        eq(oauthRefreshToken.clientId, clientId),
        eq(oauthRefreshToken.userId, userId),
        isNull(oauthRefreshToken.revoked),
        gt(oauthRefreshToken.expiresAt, new Date()),
      ),
    )
    .limit(1);

  return Boolean(row);
}
