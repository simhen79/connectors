import { z } from "zod";

/**
 * Output schemas, declared once and reused.
 *
 * They are what let a tool return `structuredContent` instead of a wall of
 * text: the client gets typed data it can hand straight to the model, and the
 * shape is checked on the way out, so a change to a service's return type
 * fails here rather than silently reaching the agent.
 */
export const organizationSchema = z.object({
  id: z.string(),
  name: z.string(),
  slug: z.string().nullable(),
  role: z.enum(["owner", "admin", "member"]),
  joinedAt: z.string(),
});

export const cardSchema = z.object({
  id: z.string(),
  listId: z.string(),
  listName: z.string(),
  title: z.string(),
  description: z.string().nullable(),
  assignee: z
    .object({ userId: z.string(), name: z.string(), email: z.string() })
    .nullable(),
  dueDate: z.string().nullable().describe("YYYY-MM-DD, or null"),
  index: z
    .number()
    .describe("Zero-based slot within its list; -1 in filtered results, where slots are meaningless"),
  createdAt: z.string(),
});

export const listSchema = z.object({
  id: z.string(),
  name: z.string(),
  index: z.number(),
  cardCount: z.number(),
});

export const boardSchema = z.object({
  organizationId: z.string(),
  lists: z.array(listSchema.extend({ cards: z.array(cardSchema) })),
});

export const memberSchema = z.object({
  memberId: z.string().describe("Identifies the membership — this is what the member tools take"),
  userId: z.string().describe("Identifies the person — this is what a card's assigneeId takes"),
  name: z.string(),
  email: z.string(),
  image: z.string().nullable(),
  role: z.enum(["owner", "admin", "member"]),
  joinedAt: z.string(),
});

export const inviteLinkSchema = z.object({
  id: z.string(),
  token: z.string(),
  role: z.enum(["owner", "admin", "member"]),
  url: z.string().describe("The full link to share"),
  expiresAt: z.string(),
  createdAt: z.string(),
});

/**
 * Every tool accepts this. One organisation is the common case and it can be
 * left out; someone in several must say which, and `lanes_list_organizations`
 * tells them what the choices are.
 */
export const organizationIdInput = {
  organizationId: z
    .string()
    .optional()
    .describe(
      "Which organisation to act in. Optional when you belong to exactly one; required otherwise.",
    ),
};

export const roleInput = z
  .enum(["owner", "admin", "member"])
  .describe(
    "owner: full control, including other owners. admin: manage lists, members and invites. member: read the board and edit cards.",
  );
