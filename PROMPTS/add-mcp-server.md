Hi there, I need you to create a Remote MCP Server for our app.  
 This MCP server should expose all of the tools that will allow an AI agent to  
 fully interact with our app on a user's behalf.  
 The MCP server will live in the following route.  
 [domain]/mcp

You have access to two skills that can help you out here:

- the Better Auth skill
- the MCP Builder skill

For additional context, refer to this page.  
 https://better-auth.com/docs/plugins/oauth-provider

This MCP server should also work as a claude-connector.  
 https://claude.com/docs/connectors/building

Users should be able to manage the connections from the app itself. In the app, there should be a settings page for the connected MCP servers. In there, they should be able to view all of the connected MCP clients or agents, and they should be able to revoke access to clients.
