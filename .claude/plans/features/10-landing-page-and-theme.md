# 10 — Landing page & theme

**Goal:** A front door that explains what Lanes is, and one visual direction applied consistently so the app doesn't look like a scaffold.

**Depends on:** 06 (screenshots and copy should describe what actually exists). **Blocks:** nothing.

---

## Technical details

### Which front door

Lanes is a product other people sign up for, so it gets a real landing page — but a short one. Header, hero, three capabilities, footer. No pricing section (no payments), no testimonials, no logo wall.

**Never fabricate credibility.** No invented testimonials, customer quotes, company logos, star ratings, user counts, or "trusted by 10,000 teams". The app has no users and everyone watching knows it. If a section would need social proof to work, cut the section. Same rule for imagery: show the actual UI or show nothing — no stock mockups.

### Structure — `src/app/page.tsx`

1. **Header** — the Lanes wordmark; Sign in / Get started when signed out, **Go to board** when signed in. Read the session server-side; a landing page that offers "Sign up" to someone already signed in looks broken.
2. **Hero** — one sentence a stranger understands, one supporting line, one primary action. Something close to: *"A shared Kanban board for your team."* / *"Create an organisation, invite people with a link, and move work across the board together."* → **Get started**.
3. **What you can do** — three concrete capabilities, named as actions, not adjectives:
   - "Drag cards across the board" — not "Powerful"
   - "Invite your team with one link"
   - "Owners, admins and members, with the permissions you'd expect"
4. **Footer** — Lanes, the year, and only links that exist.

If a screenshot is wanted, take a real one of the finished board. Adding it is optional; faking it is not an option.

### Visual direction

**Cool and slightly technical** — this is a tool for people who ship things, not a consumer app. Deliberately not Trello-blue, so it reads as its own product on camera.

Set it in **one place**: the CSS variables shadcn wrote into `src/app/globals.css`. Never scatter one-off colours through components.

- `--primary` — an indigo/violet, around `oklch(0.55 0.22 275)` in light and a lighter `oklch(0.68 0.19 275)` in dark. This one variable does most of the work.
- Neutrals (`--background`, `--foreground`, `--muted`, `--border`) — cool greys rather than shadcn's near-neutral default. Cool reads technical; warm would read editorial and fight the product.
- `--radius: 0.5rem` — a touch tighter than the 0.625rem default. Precise without being severe.
- Font — the scaffold already ships Geist Sans, which suits this direction; keep it. If it ever feels wrong, `next/font/google` in `layout.tsx` is a one-line change that shifts the app's character more than any colour will.

**Both the `:root` and `.dark` blocks must be edited.** A primary that's legible on white and invisible on near-black is a bug users hit immediately. Check every screen in both.

### Spacing and layout

Constrain content width (`max-w-5xl` for the landing page and members table) and let it breathe. Cramped, full-width, edge-to-edge content is the clearest tell of a scaffold. The board is the deliberate exception — it spans the viewport, because that's what a board is for.

### Metadata

Set `title` and `description` in `src/app/layout.tsx` — "Lanes — a shared Kanban board for your team". The browser tab is on screen for the entire video. Add a favicon, or delete the Next.js default rather than shipping someone else's mark.

### Empty-state audit

Sweep every list-shaped surface once, at the end. Each needs a first-run state that reads as intentional rather than broken:

| Surface | Empty state |
| --- | --- |
| Board, no lists | "Add your first list" (admin) / "No lists yet — an admin can add one" (member) |
| Column, no cards | "No cards yet" |
| Members, org of one | "It's just you — invite someone with a link" |
| Org switcher, one org | Show the org, no chrome suggesting more exist |

### Missing-key notice

With `POSTGRES_URL` or `BETTER_AUTH_SECRET` absent, the app must still boot and render a short, plain notice naming the missing variable and what to do. Never a stack trace. Use `src/lib/env.ts` from feature 02.

---

## Acceptance criteria

- [ ] Signed out, `/` explains what Lanes is; every visible string is about this product.
- [ ] No invented testimonials, logos, ratings, user counts, or stock mockups anywhere.
- [ ] Signed in, the landing header offers **Go to board** rather than Sign up.
- [ ] The three capabilities describe features that actually exist and work.
- [ ] The footer links only to pages that exist.
- [ ] `--primary` and `--radius` are set once in `globals.css`; no hard-coded hex values in components.
- [ ] Landing, board, members, card dialog, sign-in and join pages all checked in **light and dark** mode.
- [ ] All of the above checked at **375px** — nothing overflows except the board, which scrolls horizontally by design.
- [ ] The browser tab shows "Lanes", not "Create Next App", and the default Next.js favicon is gone.
- [ ] Every surface in the empty-state table reads as intentional.
- [ ] With `.env` values removed, the app boots and names the missing variable.
- [ ] No `create-next-app` boilerplate survives anywhere in the project.

---

## Out of scope

Pricing (no payments), blog, docs, marketing site beyond one page, SEO work, OG images, analytics, cookie banner, light/dark toggle (respect the system preference — one less control to explain).
