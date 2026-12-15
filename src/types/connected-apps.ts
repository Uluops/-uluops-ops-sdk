import { z } from 'zod';

/**
 * Org-owner view of delegated access (mcp-uluops-ai spec §6.3, R25/R31/R32; checklist P1a-0b, D6).
 *
 * `GET /orgs/:slug/connected-apps` lists the live OAuth grants that include the org, and whether
 * the org refuses delegated access. `PUT /orgs/:slug/delegated-access` sets that refusal. Both are
 * org admin/owner surfaces, session-authenticated (the dashboard's P4b2 page).
 *
 * The wire shape was settled here, ahead of the server (ops-api P3f2), on 2026-12-14 (Alex):
 * - the GET envelope mirrors `GET /orgs/:slug/members` — `{ data: { refusesDelegation, grants }, count }`;
 * - `member` is the user, not the membership — a grant belongs to a user — so it carries `userId`
 *   and the three nullable identity fields platform's `OrgMemberInfo` carries, and no membership id;
 * - `lastUsedAt` is `null` for a grant never used;
 * - `scopes` is `string[]`, NOT a pinned enum: a scope added server-side must not make every read
 *   of this page throw (a pinned `z.enum` throws on an unknown member);
 * - the PUT answers `{ data: { refusesDelegation } }`, the state after the write.
 */
export const ConnectedAppMemberSchema = z.object({
  userId: z.string(),
  email: z.string().nullable(),
  name: z.string().nullable(),
  username: z.string().nullable(),
});
export type ConnectedAppMember = z.infer<typeof ConnectedAppMemberSchema>;

export const OrgConnectedAppGrantSchema = z.object({
  member: ConnectedAppMemberSchema,
  clientName: z.string(),
  scopes: z.array(z.string()),
  createdAt: z.string(),
  /** `null` when the grant has never been used. */
  lastUsedAt: z.string().nullable(),
});
export type OrgConnectedAppGrant = z.infer<typeof OrgConnectedAppGrantSchema>;

/** The unwrapped `data` of `GET /orgs/:slug/connected-apps`. */
export const OrgConnectedAppsSchema = z.object({
  refusesDelegation: z.boolean(),
  grants: z.array(OrgConnectedAppGrantSchema),
});
export type OrgConnectedApps = z.infer<typeof OrgConnectedAppsSchema>;

/** The unwrapped `data` of `PUT /orgs/:slug/delegated-access`: the org's state after the write. */
export const OrgDelegatedAccessSchema = z.object({
  refusesDelegation: z.boolean(),
});
export type OrgDelegatedAccess = z.infer<typeof OrgDelegatedAccessSchema>;
