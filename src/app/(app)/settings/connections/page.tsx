import { requireOrg } from "@/lib/authz";
import { hasStablePublicUrl } from "@/lib/env";
import { configuredOrigin } from "@/lib/public-url";
import { listConnections } from "@/lib/services/connections";
import { ConnectionsPanel } from "@/components/settings/connections-panel";

export default async function ConnectionsSettingsPage() {
  const { user } = await requireOrg();
  const connections = await listConnections(user.id);

  return (
    <main className="mx-auto w-full max-w-5xl flex-1 overflow-y-auto p-6">
      <header className="mb-6">
        <h1 className="text-2xl font-semibold tracking-tight">Connections</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          AI assistants and other applications you&apos;ve connected to your Lanes
          account, and the endpoint they connect to.
        </p>
      </header>

      <ConnectionsPanel
        connections={connections}
        // Falls back to a placeholder rather than the browser's origin: the
        // endpoint people need is the deployed one, and on localhost the
        // browser's origin is the wrong answer to copy into Claude.
        mcpUrl={configuredOrigin ? `${configuredOrigin}/mcp-server` : "https://<your-domain>/mcp-server"}
        stable={hasStablePublicUrl}
      />
    </main>
  );
}
