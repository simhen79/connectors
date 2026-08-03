# 07 — Card details

**Goal:** Clicking a card opens a panel where its description, assignee and due date can be edited, and the card face reflects them.

**Depends on:** 06. **Blocks:** nothing.

The columns from 05 already exist and are nullable, so this feature adds **no migration**.

---

## Technical details

### Install

```bash
pnpm dlx shadcn@latest add dialog textarea select avatar badge
```

### Opening it

Clicking a card opens a shadcn `Dialog`. This is why feature 06 set `activationConstraint: { distance: 5 }` — with a click and a drag on the same element, the drag threshold is what keeps them apart. Verify both still work after wiring the dialog; it's the likeliest regression in this feature.

Keep the open card's id in the board's state (`openCardId`) rather than mounting a dialog per card — one dialog, driven by id.

### Fields

| Field | Control | Behaviour |
| --- | --- | --- |
| Title | `Input` | Saves on blur or Enter; must not be empty |
| Description | `Textarea` | Saves on blur; plain text |
| Assignee | `Select` | Org members + an "Unassigned" option |
| Due date | `<input type="date">` | Native; clearable |

**A native date input, not a calendar component.** shadcn's date picker pulls in `react-day-picker` and a popover for something the browser already does well, and the native control is better on a phone. If a styled calendar is wanted later it's a drop-in swap.

Store `dueDate` as a `Date` at midnight from the `YYYY-MM-DD` string; send back `null` when cleared. Watch the timezone: parse as local, not UTC, or dates land a day early for anyone west of Greenwich.

### Assignee options

The dialog needs the org's members. Fetch them **once in the board page's server component** and pass down, rather than per-card:

```ts
const members = await auth.api.listMembers({
  query: { organizationId: orgId, limit: 100 },
  headers: await headers(),
});
```

Pass a trimmed `{ id, name, email, image }[]` — the board doesn't need the full member records, and this list is also what feature 08 renders.

### Saving

One action, `updateCard(cardId, patch)`, where `patch` is a partial of `{ title, description, assigneeId, dueDate }`:

- `requireOrg()` then `assertCardInOrg(cardId, orgId)` — same laundering as every other card mutation.
- **Validate `assigneeId` is a member of this org.** It arrives from the client, and without the check any user id in the database can be assigned to a card. Assigning across tenants is a real leak, not a cosmetic one: it puts a name and email from another org onto the card face.
- Empty description → store `null`, not `""`.
- `revalidatePath("/board")` on success.

Any org member can edit any card — no per-card ownership. That's the collaborative model and it matches the role matrix.

### Card face

The tile shows, when set: the assignee as a small avatar (initials fallback), and the due date as a `Badge` — muted normally, amber when due today, red when overdue. Both hidden when unset so a plain card stays plain. A description shows only as a small "≡" glyph; the tile is not the place to render its text.

### Deleting

Move Delete into the dialog footer, with a confirm. The hover `⋯` menu from feature 06 can stay for speed.

---

## Acceptance criteria

- [ ] Clicking a card opens the dialog; dragging a card still works and does **not** open it.
- [ ] Title, description, assignee and due date each save and survive a hard refresh.
- [ ] Clearing the description stores `null`; clearing the due date stores `null`.
- [ ] An empty title is rejected and the previous title is kept.
- [ ] The assignee dropdown lists exactly the current org's members plus "Unassigned".
- [ ] `updateCard` with an `assigneeId` belonging to a user **outside** the org is rejected — checked deliberately with two orgs.
- [ ] `updateCard` with a `cardId` from another org is rejected.
- [ ] A due date of today shows amber; yesterday shows red; next week shows muted.
- [ ] A due date set to today reads as today (no off-by-one from UTC parsing).
- [ ] The avatar falls back to initials when a member has no image.
- [ ] Removing a member from the org leaves their cards in place, shown as unassigned.
- [ ] Deleting from the dialog confirms first, closes the dialog, and removes the tile.
- [ ] Dialog is usable at 375px and correct in dark mode.

---

## Out of scope

Comments, attachments, labels, checklists, card history (all cut from v1). Rich-text descriptions — plain text only. Multiple assignees.
