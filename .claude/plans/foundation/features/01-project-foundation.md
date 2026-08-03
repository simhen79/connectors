# 01 — Project foundation

**Goal:** A running Next.js app in `C:\tutorial\claude-connector`, styled with Tailwind and wired for shadcn/ui, that everything else builds on.

**Depends on:** nothing. **Blocks:** everything.

---

## Technical details

### The directory is not empty

`.claude/plans/` already exists in this folder, and `create-next-app` refuses to scaffold into a directory containing files it doesn't recognise (`.claude` is not on its allow-list). **Do not fall back to a subfolder** — the project root is this directory. Scaffold to a temp dir and move the result up:

```bash
npx create-next-app@latest .scaffold-tmp --typescript --tailwind --eslint --app --src-dir --import-alias "@/*" --turbopack --use-pnpm
shopt -s dotglob && mv .scaffold-tmp/* . && rmdir .scaffold-tmp
```

`dotglob` is what moves `.gitignore` and `.eslintrc` along with everything else — without it they are silently left behind and `rmdir` fails. Nothing currently collides, so no merge is needed; if a prompt appears for an option the flags don't cover, accept the default.

This yields Next 16 with React 19 and the App Router.

### Name it

`create-next-app` derives the package name from the folder, which here is `claude-connector` — wrong:

```bash
npm pkg set name=lanes
```

### shadcn/ui

```bash
pnpm dlx shadcn@latest init -d
pnpm dlx shadcn@latest add button card input label
```

Add further components only as pages need them. Later features call for `dialog`, `select`, `textarea`, `dropdown-menu`, `badge`, `avatar`, `sonner`, `table`, `alert` — leave them until the feature that uses them.

### Environment file

Create an empty `.env` at the project root and confirm `.gitignore` contains `.env*`. Later features append to it.

### Housekeeping

- Strip the `create-next-app` boilerplate out of `src/app/page.tsx` — replace it with a single line naming the app. Feature 10 builds the real landing page; what matters here is that no scaffold text survives.
- Leave `src/app/globals.css` alone apart from what shadcn wrote. Theming happens in feature 10, in one place.
- This is not a git repository yet. Run `git init` and commit the scaffold — it makes every later migration reviewable as a diff.

---

## Acceptance criteria

- [ ] `package.json` sits directly in `C:\tutorial\claude-connector` — there is no nested project folder and no `.scaffold-tmp` left behind.
- [ ] `package.json` `name` is `lanes`.
- [ ] `.claude/plans/` survived the move with both plan files intact.
- [ ] `pnpm dev` starts with no errors and `http://localhost:3000` renders.
- [ ] A shadcn `<Button>` imported into `src/app/page.tsx` renders styled (proves Tailwind + shadcn + the `@/*` alias all resolve).
- [ ] `src/app/page.tsx` contains no `create-next-app` boilerplate — no Vercel logo, no "Deploy now", no "Read our docs".
- [ ] `.env` exists at the root and `.env*` is git-ignored.
- [ ] `git log` shows one commit containing the scaffold.

---

## Out of scope

Theming, fonts, the real landing page (all feature 10). Any database or auth code.
