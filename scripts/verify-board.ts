import "dotenv/config";
import { and, asc, eq, inArray } from "drizzle-orm";
import { db } from "@/lib/db";
import { card, inviteLink, list, member, organization, user } from "@/lib/db/schema";
import {
  assertCardInOrg,
  assertListInOrg,
  getBoard,
  placeCardAt,
  rebalanceList,
  seedStarterLists,
} from "@/lib/board";
import { needsRebalance, positionBetween, POSITION_STEP } from "@/lib/ordering";

let failures = 0;
function check(label: string, condition: boolean, detail?: unknown) {
  if (condition) {
    console.log(`  PASS  ${label}`);
  } else {
    failures++;
    console.log(`  FAIL  ${label}`, detail ?? "");
  }
}

async function expectThrows(label: string, fn: () => Promise<unknown>) {
  try {
    await fn();
    check(label, false, "did not throw");
  } catch (e) {
    check(label, true, (e as Error).message);
  }
}

async function main() {
  console.log("\nordering.positionBetween — four boundaries");
  check("empty list -> POSITION_STEP", positionBetween(undefined, undefined) === 1000);
  check("insert at head -> next - STEP", positionBetween(undefined, 1000) === 0);
  check("insert at tail -> prev + STEP", positionBetween(1000, undefined) === 2000);
  check("insert between -> midpoint", positionBetween(1000, 2000) === 1500);
  check("needsRebalance false for a wide gap", needsRebalance(1000, 2000) === false);
  check("needsRebalance true for a closed gap", needsRebalance(1000, 1000.00001) === true);

  // Start from a clean slate so a failed run doesn't poison the next one.
  await db.delete(organization).where(inArray(organization.id, ["verify-org-a", "verify-org-b"]));
  await db.delete(user).where(inArray(user.id, ["verify-user", "verify-creator"]));

  // Two throwaway orgs, so tenancy is verified with real rows rather than assumed.
  const [orgA] = await db
    .insert(organization)
    .values({ id: "verify-org-a", name: "Verify A", slug: "verify-a", createdAt: new Date() })
    .returning();
  const [orgB] = await db
    .insert(organization)
    .values({ id: "verify-org-b", name: "Verify B", slug: "verify-b", createdAt: new Date() })
    .returning();

  const [assignee] = await db
    .insert(user)
    .values({
      id: "verify-user",
      name: "Verify User",
      email: "verify@demo.test",
      emailVerified: false,
      createdAt: new Date(),
      updatedAt: new Date(),
    })
    .returning();

  const [creator] = await db
    .insert(user)
    .values({
      id: "verify-creator",
      name: "Verify Creator",
      email: "verify-creator@demo.test",
      emailVerified: false,
      createdAt: new Date(),
      updatedAt: new Date(),
    })
    .returning();

  await db.insert(member).values({
    id: "verify-member",
    organizationId: orgA.id,
    userId: assignee.id,
    role: "owner",
    createdAt: new Date(),
  });

  console.log("\ngetBoard");
  check("org with no lists returns []", (await getBoard(orgA.id)).length === 0);

  await seedStarterLists(orgA.id);
  const seeded = await getBoard(orgA.id);
  check(
    "seedStarterLists creates To Do / Doing / Done in order",
    seeded.map((l) => l.name).join(",") === "To Do,Doing,Done",
    seeded.map((l) => l.name),
  );
  check(
    "seeded positions are 1000/2000/3000",
    seeded.map((l) => l.position).join(",") === "1000,2000,3000",
  );

  const todo = seeded[0];
  await db.insert(card).values([
    { id: "verify-card-1", listId: todo.id, title: "First", position: 1000 },
    { id: "verify-card-2", listId: todo.id, title: "Second", position: 2000 },
    { id: "verify-card-3", listId: todo.id, title: "Third", position: 3000, assigneeId: assignee.id },
  ]);

  const board = await getBoard(orgA.id);
  check(
    "lists come back in position order, each with its cards in order",
    board[0].cards.map((c) => c.title).join(",") === "First,Second,Third",
    board[0].cards.map((c) => c.title),
  );

  console.log("\ntenancy guards");
  await seedStarterLists(orgB.id);
  const orgBLists = await getBoard(orgB.id);
  check("orgB board does not contain orgA's cards", orgBLists.every((l) => l.cards.length === 0));

  await expectThrows("assertCardInOrg rejects a card from another org", () =>
    assertCardInOrg("verify-card-1", orgB.id),
  );
  await expectThrows("assertListInOrg rejects a list from another org", () =>
    assertListInOrg(todo.id, orgB.id),
  );
  check(
    "assertCardInOrg accepts a card from its own org",
    (await assertCardInOrg("verify-card-1", orgA.id)).id === "verify-card-1",
  );

  console.log("\nrebalance");
  // Force two cards to within MIN_GAP, the way fifty drops between the same
  // neighbours eventually would.
  await db.update(card).set({ position: 1000.000001 }).where(eq(card.id, "verify-card-2"));
  const tight = await db.select().from(card).where(eq(card.listId, todo.id));
  const sorted = [...tight].sort((a, b) => a.position - b.position);
  check(
    "gap is closed before rebalancing",
    needsRebalance(sorted[0].position, sorted[1].position) === true,
  );

  const rebalanced = await rebalanceList(todo.id);
  check(
    "positions come back as clean multiples of 1000",
    rebalanced.map((c) => c.position).join(",") === "1000,2000,3000",
    rebalanced.map((c) => c.position),
  );
  const reread = await db
    .select()
    .from(card)
    .where(eq(card.listId, todo.id))
    .orderBy(card.position);
  check(
    "rebalanced positions were persisted",
    reread.map((c) => c.position).join(",") === "1000,2000,3000",
    reread.map((c) => c.position),
  );
  check("POSITION_STEP is 1000", POSITION_STEP === 1000);

  console.log("\nfifty consecutive drops between the same two cards");
  // The real failure mode: halving the same gap over and over until float64
  // runs out of room and two rows share a position.
  await db.insert(card).values({
    id: "verify-card-4",
    listId: todo.id,
    title: "Traveller",
    position: 4000,
  });
  for (let i = 0; i < 50; i++) {
    // Always drop it back between the same two neighbours (index 1).
    await placeCardAt("verify-card-4", todo.id, 1);
  }
  const afterFifty = await db
    .select()
    .from(card)
    .where(eq(card.listId, todo.id))
    .orderBy(asc(card.position), asc(card.createdAt));
  const positions = afterFifty.map((c) => c.position);
  check(
    "order is intact after 50 drops",
    afterFifty.map((c) => c.title).join(",") === "First,Traveller,Second,Third",
    afterFifty.map((c) => c.title),
  );
  check(
    "no two cards share a position",
    new Set(positions).size === positions.length,
    positions,
  );
  check(
    "rebalance fired — gaps never collapsed",
    positions.every((p, i) => i === 0 || p - positions[i - 1] > 0.0001),
    positions,
  );
  await db.delete(card).where(eq(card.id, "verify-card-4"));

  console.log("\ncascades");
  await db.delete(user).where(eq(user.id, assignee.id));
  const [orphanCard] = await db.select().from(card).where(eq(card.id, "verify-card-3"));
  check(
    "deleting a user leaves their card in place, unassigned",
    Boolean(orphanCard) && orphanCard.assigneeId === null,
    orphanCard,
  );

  // createdBy has no cascade, so the link is attributed to a user who survives
  // the deletion above.
  await db.insert(inviteLink).values({
    id: "verify-invite",
    organizationId: orgA.id,
    token: "verify-invite-token",
    role: "member",
    createdBy: creator.id,
    expiresAt: new Date(Date.now() + 86_400_000),
  });

  await db.delete(organization).where(eq(organization.id, orgA.id));
  const listsLeft = await db.select().from(list).where(eq(list.organizationId, orgA.id));
  const cardsLeft = await db.select().from(card).where(eq(card.listId, todo.id));
  const linksLeft = await db
    .select()
    .from(inviteLink)
    .where(eq(inviteLink.organizationId, orgA.id));
  check("deleting an org removes its lists", listsLeft.length === 0, listsLeft.length);
  check("deleting an org removes its cards", cardsLeft.length === 0, cardsLeft.length);
  check("deleting an org removes its invite links", linksLeft.length === 0, linksLeft.length);

  // Clean up the second throwaway org.
  await db.delete(organization).where(eq(organization.id, orgB.id));
  const leftovers = await db
    .select()
    .from(organization)
    .where(and(eq(organization.id, orgB.id)));
  await db.delete(user).where(eq(user.id, creator.id));
  check("throwaway data removed", leftovers.length === 0);

  console.log(failures === 0 ? "\nALL CHECKS PASSED\n" : `\n${failures} CHECK(S) FAILED\n`);
  process.exit(failures === 0 ? 0 : 1);
}

main().catch((e) => {
  console.error("SCRIPT ERROR:", e);
  process.exit(1);
});
