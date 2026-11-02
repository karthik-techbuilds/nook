import { createMcpHandler, withMcpAuth } from "mcp-handler";
import { verifyToken } from "@/lib/mcp/auth";
import { INSTRUCTIONS, registerTools } from "@/lib/mcp/tools";

// Every tool here is a quick Supabase read/write, so cap how long any one
// request can hold a Fluid instance's memory — otherwise an idle or
// reconnecting MCP client can run the clock (and Fluid Provisioned Memory
// billing) far longer than any tool call actually needs.
export const maxDuration = 60;

// The AI connector's endpoint. Add https://<app>/api/mcp as a custom
// connector in Claude or any MCP client; it signs in through Supabase's OAuth server and the
// consent page at /oauth/consent.
const handler = withMcpAuth(
  createMcpHandler(registerTools, { serverInfo: { name: "nook", version: "1.0.0" }, instructions: INSTRUCTIONS }),
  verifyToken,
  { required: true, resourceMetadataPath: "/.well-known/oauth-protected-resource/api/mcp" },
);

export { handler as GET, handler as POST, handler as DELETE };
