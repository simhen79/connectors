<!-- BEGIN:nextjs-agent-rules -->
# This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` before writing any code. Heed deprecation notices.
<!-- END:nextjs-agent-rules -->

## TESTING THE APP

- Always test the app using the Playwright MCP server
- Reuse the same data, do not create new user data for each test. Store the data in .claude/test_data.json

## DATABASE

- Schema changes are always `pnpm db:generate` → read the SQL in `drizzle/` → `pnpm db:migrate`.
- **Never** run `drizzle-kit push`. `db:push` is deliberately absent from `package.json`.
