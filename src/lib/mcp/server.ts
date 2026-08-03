import "server-only";

import { McpServer, type AuthInfo } from "@modelcontextprotocol/server";
import { z } from "zod";
import type { OrgContext } from "@/lib/authz";
import type { Result } from "@/lib/services/result";
import * as board from "@/lib/services/board";
import * as invites from "@/lib/services/invites";
import * as members from "@/lib/services/members";
import { listUserOrganizations } from "@/lib/services/organizations";
import {
  assertCanWrite,
  orgContextFor,
  resolveCaller,
  type McpCaller,
} from "@/lib/mcp/context";
import {
  boardSchema,
  cardSchema,
  inviteLinkSchema,
  listSchema,
  memberSchema,
  organizationIdInput,
  organizationSchema,
  roleInput,
} from "@/lib/mcp/schemas";

/* ------------------------------------------------------------- results ---- */

/**
 * Both faces of a result, every time: the text is what a model reads, the
 * `structuredContent` is what a client can parse. Returning only one of them
 * makes the tool useless to half the clients that call it.
 */
function data(payload: object) {
  return {
    content: [{ type: "text" as const, text: JSON.stringify(payload, null, 2) }],
    structuredContent: payload,
  };
}

/**
 * A refusal is a normal outcome, not a crash. `isError` tells the client the
 * call failed while still handing the model a sentence it can act on — "The
 * last owner cannot be demoted." is a fact worth relaying to the user, not a
 * transport failure worth retrying.
 */
function refuse(message: string) {
  return { content: [{ type: "text" as const, text: message }], isError: true as const };
}

/**
 * The service returns a relative `path` because it has no idea what host it is
 * running on. Only the assembled URL is worth handing to an agent, so the
 * half-built one doesn't travel.
 */
function toInviteView(link: invites.InviteLinkView, origin: string) {
  const { path, ...rest } = link;
  return { ...rest, url: `${origin}${path}` };
}

/* ----------------------------------------------------------- the server ---- */

/**
 * Builds a server for one request. Cheap to construct and never shared, so the
 * caller's identity is a closure variable rather than something threaded
 * through every handler — and there is no instance that could outlive the token
 * that created it.
 */
export function buildMcpServer(authInfo: AuthInfo | undefined, origin: string): McpServer {
  const server = new McpServer(
    { name: "lanes", version: "1.0.0" },
    {
      instructions: [
        "Lanes is a kanban board. An organisation *is* a board: it owns the lists, the lists own the cards, and everyone in the organisation shares them.",
        "",
        "Start with lanes_whoami to learn who you are acting as and which organisations they belong to. Every tool takes an optional organizationId, which is only required when the user belongs to more than one.",
        "",
        "Roles: a member reads the board and edits any card; an admin also creates, renames and deletes lists and manages members and invite links; an owner also manages other owners. When a tool refuses, the message says exactly which rule stopped it — relay it rather than retrying.",
        "",
        "Card positions are indexes, not scores: lanes_move_card takes the zero-based slot the card should occupy in the target list.",
      ].join("\n"),
    },
  );

  /**
   * The services return refusals as values, so anything that *throws* here is
   * unexpected — a dropped database connection, a bug. Those must not reach the
   * agent verbatim: a raw error is a leak of internals and, worse, reads like
   * something worth retrying. Log it, say so plainly, move on.
   */
  async function attempt<T>(body: () => Promise<T>) {
    try {
      return await body();
    } catch (error) {
      console.error("[mcp] tool failed", error);
      return refuse(
        "Lanes couldn't complete that — something failed on our side rather than in your request. Try again in a moment.",
      );
    }
  }

  /**
   * Resolves the caller once per tool call rather than once per server, so a
   * membership change lands on the very next call.
   */
  async function withOrg(
    organizationId: string | undefined,
    options: { write: boolean },
    body: (ctx: OrgContext, caller: McpCaller) => Promise<Result<object>>,
  ) {
    return attempt(async () => {
      const caller = await resolveCaller(authInfo, origin);
      if (!caller.ok) return refuse(caller.error);

      if (options.write) {
        const denied = assertCanWrite(caller.data);
        if (denied) return refuse(denied);
      }

      const ctx = await orgContextFor(caller.data, organizationId);
      if (!ctx.ok) return refuse(ctx.error);

      const result = await body(ctx.data, caller.data);
      return result.ok ? data(result.data) : refuse(result.error);
    });
  }

  const READ = { readOnlyHint: true, openWorldHint: false } as const;
  const WRITE = { readOnlyHint: false, destructiveHint: false, openWorldHint: false } as const;
  const DESTRUCTIVE = { readOnlyHint: false, destructiveHint: true, openWorldHint: false } as const;

  /* ------------------------------------------------------------ identity -- */

  server.registerTool(
    "lanes_whoami",
    {
      title: "Who am I",
      description:
        "The Lanes account this connection acts as, the organisations it belongs to with the role held in each, and what this connection is permitted to do. Call this first — the organisation ids it returns are what every other tool's organizationId expects.",
      inputSchema: z.object({}),
      outputSchema: z.object({
        user: z.object({ id: z.string(), name: z.string(), email: z.string() }),
        organizations: z.array(organizationSchema),
        canWrite: z.boolean(),
        grantedScopes: z.array(z.string()),
      }),
      annotations: READ,
    },
    async () =>
      attempt(async () => {
        const caller = await resolveCaller(authInfo, origin);
        if (!caller.ok) return refuse(caller.error);

        const organizations = await listUserOrganizations(caller.data.user.id);

        return data({
          user: {
            id: caller.data.user.id,
            name: caller.data.user.name,
            email: caller.data.user.email,
          },
          organizations: organizations.map((org) => ({
            ...org,
            joinedAt: org.joinedAt.toISOString(),
          })),
          canWrite: assertCanWrite(caller.data) === null,
          grantedScopes: caller.data.scopes,
        });
      }),
  );

  server.registerTool(
    "lanes_list_organizations",
    {
      title: "List organisations",
      description:
        "Every organisation this account belongs to, with the role held in each. Use it to find the organizationId for the other tools when the account belongs to more than one.",
      inputSchema: z.object({}),
      outputSchema: z.object({ organizations: z.array(organizationSchema) }),
      annotations: READ,
    },
    async () =>
      attempt(async () => {
        const caller = await resolveCaller(authInfo, origin);
        if (!caller.ok) return refuse(caller.error);

        const organizations = await listUserOrganizations(caller.data.user.id);
        return data({
          organizations: organizations.map((org) => ({
            ...org,
            joinedAt: org.joinedAt.toISOString(),
          })),
        });
      }),
  );

  /* --------------------------------------------------------------- board -- */

  server.registerTool(
    "lanes_get_board",
    {
      title: "Get the board",
      description:
        "The whole board: every list in order, and every card in each list in order, with assignees and due dates resolved. This is the one call that answers 'what is on the board' — prefer it over walking lists and cards separately.",
      inputSchema: z.object({ ...organizationIdInput }),
      outputSchema: boardSchema,
      annotations: READ,
    },
    async ({ organizationId }) =>
      withOrg(organizationId, { write: false }, (ctx) => board.readBoard(ctx)),
  );

  server.registerTool(
    "lanes_get_card",
    {
      title: "Get a card",
      description:
        "One card in full, including which list it sits in and the zero-based slot it occupies there.",
      inputSchema: z.object({ cardId: z.string(), ...organizationIdInput }),
      outputSchema: cardSchema,
      annotations: READ,
    },
    async ({ cardId, organizationId }) =>
      withOrg(organizationId, { write: false }, (ctx) => board.readCard(ctx, cardId)),
  );

  server.registerTool(
    "lanes_search_cards",
    {
      title: "Search cards",
      description:
        "Find cards across the whole board by text, list, assignee or due date. Text matches the title and the description, case-insensitively. Every filter is optional; with none, this returns the first cards on the board.",
      inputSchema: z.object({
        query: z.string().optional().describe("Matched against card titles and descriptions"),
        listId: z.string().optional().describe("Restrict to one list"),
        assigneeId: z
          .string()
          .optional()
          .describe("A member's userId, or the literal \"unassigned\" for cards nobody owns"),
        dueBefore: z
          .string()
          .optional()
          .describe("YYYY-MM-DD — only cards due on or before this date"),
        limit: z.number().int().min(1).max(200).optional().describe("Default 50, max 200"),
        ...organizationIdInput,
      }),
      outputSchema: z.object({ cards: z.array(cardSchema) }),
      annotations: READ,
    },
    async ({ organizationId, ...search }) =>
      withOrg(organizationId, { write: false }, async (ctx) => {
        const result = await board.searchCards(ctx, search);
        return result.ok ? { ok: true, data: { cards: result.data } } : result;
      }),
  );

  /* --------------------------------------------------------------- cards -- */

  server.registerTool(
    "lanes_create_card",
    {
      title: "Create a card",
      description:
        "Add a card to the end of a list. Any member may create cards. Assigning someone requires their userId, which lanes_list_members returns.",
      inputSchema: z.object({
        listId: z.string(),
        title: z.string().describe("Required and non-empty"),
        description: z.string().optional(),
        assigneeId: z.string().optional().describe("A member's userId"),
        dueDate: z.string().optional().describe("YYYY-MM-DD"),
        ...organizationIdInput,
      }),
      outputSchema: cardSchema,
      annotations: WRITE,
    },
    async ({ organizationId, ...input }) =>
      withOrg(organizationId, { write: true }, (ctx) => board.addCard(ctx, input)),
  );

  server.registerTool(
    "lanes_update_card",
    {
      title: "Update a card",
      description:
        "Change a card's title, description, assignee or due date. Only the fields you pass are touched. Pass null to description, assigneeId or dueDate to clear it. Any member may edit any card.",
      inputSchema: z.object({
        cardId: z.string(),
        title: z.string().optional(),
        description: z.string().nullable().optional(),
        assigneeId: z
          .string()
          .nullable()
          .optional()
          .describe("A member's userId, or null to unassign"),
        dueDate: z.string().nullable().optional().describe("YYYY-MM-DD, or null to clear"),
        ...organizationIdInput,
      }),
      outputSchema: cardSchema,
      annotations: WRITE,
    },
    async ({ cardId, organizationId, ...patch }) =>
      withOrg(organizationId, { write: true }, (ctx) => board.changeCard(ctx, cardId, patch)),
  );

  server.registerTool(
    "lanes_move_card",
    {
      title: "Move a card",
      description:
        "Move a card to a slot in a list — the same list to reorder it, a different one to advance it. targetIndex is zero-based and counts the card's position among the others once it has landed, so 0 puts it at the top and the list's current card count puts it at the bottom.",
      inputSchema: z.object({
        cardId: z.string(),
        targetListId: z.string(),
        targetIndex: z.number().int().min(0).describe("Zero-based slot in the target list"),
        ...organizationIdInput,
      }),
      outputSchema: cardSchema,
      annotations: WRITE,
    },
    async ({ cardId, targetListId, targetIndex, organizationId }) =>
      withOrg(organizationId, { write: true }, (ctx) =>
        board.moveCard(ctx, cardId, targetListId, targetIndex),
      ),
  );

  server.registerTool(
    "lanes_delete_card",
    {
      title: "Delete a card",
      description:
        "Permanently delete a card. This cannot be undone, and any member may do it — confirm with the user before calling it.",
      inputSchema: z.object({ cardId: z.string(), ...organizationIdInput }),
      outputSchema: z.object({ deletedCardId: z.string() }),
      annotations: DESTRUCTIVE,
    },
    async ({ cardId, organizationId }) =>
      withOrg(organizationId, { write: true }, async (ctx) => {
        const result = await board.deleteCard(ctx, cardId);
        return result.ok ? { ok: true, data: { deletedCardId: cardId } } : result;
      }),
  );

  /* --------------------------------------------------------------- lists -- */

  server.registerTool(
    "lanes_create_list",
    {
      title: "Create a list",
      description:
        "Add a list (a column) to the end of the board. Owners and admins only.",
      inputSchema: z.object({ name: z.string(), ...organizationIdInput }),
      outputSchema: listSchema,
      annotations: WRITE,
    },
    async ({ name, organizationId }) =>
      withOrg(organizationId, { write: true }, (ctx) => board.addList(ctx, name)),
  );

  server.registerTool(
    "lanes_rename_list",
    {
      title: "Rename a list",
      description: "Rename a list. Owners and admins only.",
      inputSchema: z.object({ listId: z.string(), name: z.string(), ...organizationIdInput }),
      outputSchema: listSchema,
      annotations: WRITE,
    },
    async ({ listId, name, organizationId }) =>
      withOrg(organizationId, { write: true }, (ctx) => board.renameList(ctx, listId, name)),
  );

  server.registerTool(
    "lanes_delete_list",
    {
      title: "Delete a list",
      description:
        "Permanently delete a list *and every card in it*. Owners and admins only. This cannot be undone — read the list's cards back to the user and confirm before calling it.",
      inputSchema: z.object({ listId: z.string(), ...organizationIdInput }),
      outputSchema: z.object({ deletedListId: z.string() }),
      annotations: DESTRUCTIVE,
    },
    async ({ listId, organizationId }) =>
      withOrg(organizationId, { write: true }, async (ctx) => {
        const result = await board.deleteList(ctx, listId);
        return result.ok ? { ok: true, data: { deletedListId: listId } } : result;
      }),
  );

  /* ------------------------------------------------------------- members -- */

  server.registerTool(
    "lanes_list_members",
    {
      title: "List members",
      description:
        "Everyone in the organisation, owners first. Note the two ids: userId identifies the person and is what a card's assigneeId takes; memberId identifies the membership and is what the member tools take.",
      inputSchema: z.object({ ...organizationIdInput }),
      outputSchema: z.object({ members: z.array(memberSchema) }),
      annotations: READ,
    },
    async ({ organizationId }) =>
      withOrg(organizationId, { write: false }, async (ctx) => {
        const result = await members.readMembers(ctx);
        return result.ok
          ? {
              ok: true as const,
              data: {
                members: result.data.map((m) => ({ ...m, joinedAt: m.joinedAt.toISOString() })),
              },
            }
          : result;
      }),
  );

  server.registerTool(
    "lanes_change_member_role",
    {
      title: "Change a member's role",
      description:
        "Promote or demote someone. Owners and admins only, and only an owner may involve another owner. You cannot change your own role, and the last owner cannot be demoted.",
      inputSchema: z.object({
        memberId: z.string().describe("From lanes_list_members — the membership id, not the userId"),
        role: roleInput,
        ...organizationIdInput,
      }),
      outputSchema: memberSchema,
      annotations: WRITE,
    },
    async ({ memberId, role, organizationId }) =>
      withOrg(organizationId, { write: true }, async (ctx) => {
        const result = await members.changeMemberRole(ctx, memberId, role);
        return result.ok
          ? { ok: true as const, data: { ...result.data, joinedAt: result.data.joinedAt.toISOString() } }
          : result;
      }),
  );

  server.registerTool(
    "lanes_remove_member",
    {
      title: "Remove a member",
      description:
        "Remove someone from the organisation. Owners and admins only. Their cards survive, unassigned. You cannot remove yourself, and the last owner cannot be removed. Confirm with the user before calling it.",
      inputSchema: z.object({
        memberId: z.string().describe("From lanes_list_members — the membership id, not the userId"),
        ...organizationIdInput,
      }),
      outputSchema: z.object({ removedMemberId: z.string() }),
      annotations: DESTRUCTIVE,
    },
    async ({ memberId, organizationId }) =>
      withOrg(organizationId, { write: true }, async (ctx) => {
        const result = await members.removeMember(ctx, memberId);
        return result.ok ? { ok: true, data: { removedMemberId: memberId } } : result;
      }),
  );

  /* ------------------------------------------------------------- invites -- */

  server.registerTool(
    "lanes_list_invite_links",
    {
      title: "List invite links",
      description:
        "The live invite links for the organisation — revoked and expired ones are omitted. Owners and admins only. Anyone holding one of these URLs can join, so treat them as secrets.",
      inputSchema: z.object({ ...organizationIdInput }),
      outputSchema: z.object({ inviteLinks: z.array(inviteLinkSchema) }),
      annotations: READ,
    },
    async ({ organizationId }) =>
      withOrg(organizationId, { write: false }, async (ctx, caller) => {
        const result = await invites.listInviteLinks(ctx);
        return result.ok
          ? {
              ok: true as const,
              data: { inviteLinks: result.data.map((link) => toInviteView(link, caller.origin)) },
            }
          : result;
      }),
  );

  server.registerTool(
    "lanes_create_invite_link",
    {
      title: "Create an invite link",
      description:
        "Mint a shareable link that lets anyone who opens it join the organisation with the given role, for seven days. Owners and admins only. Links cannot grant ownership. Creating one revokes the existing live link for that same role.",
      inputSchema: z.object({
        role: z
          .enum(["admin", "member"])
          .describe("The role the link grants. Ownership cannot be granted by link."),
        ...organizationIdInput,
      }),
      outputSchema: inviteLinkSchema,
      annotations: WRITE,
    },
    async ({ role, organizationId }) =>
      withOrg(organizationId, { write: true }, async (ctx, caller) => {
        const result = await invites.createInviteLink(ctx, role);
        return result.ok ? { ok: true as const, data: toInviteView(result.data, caller.origin) } : result;
      }),
  );

  server.registerTool(
    "lanes_revoke_invite_link",
    {
      title: "Revoke an invite link",
      description:
        "Kill an invite link immediately. Owners and admins only. Anyone who already joined with it stays a member.",
      inputSchema: z.object({ inviteLinkId: z.string(), ...organizationIdInput }),
      outputSchema: z.object({ revokedInviteLinkId: z.string() }),
      annotations: DESTRUCTIVE,
    },
    async ({ inviteLinkId, organizationId }) =>
      withOrg(organizationId, { write: true }, async (ctx) => {
        const result = await invites.revokeInviteLink(ctx, inviteLinkId);
        return result.ok ? { ok: true, data: { revokedInviteLinkId: inviteLinkId } } : result;
      }),
  );

  return server;
}
