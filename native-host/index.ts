#!/usr/bin/env bun
// MCP Server for Cursor Browser
// Communicates with MCP clients via stdio and with Chrome extension via HTTP

import { Server } from "@modelcontextprotocol/sdk/server/index.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import {
  CallToolRequestSchema,
  ListToolsRequestSchema,
} from "@modelcontextprotocol/sdk/types.js";
import { toolDefinitions, handleToolCall } from "./tools/index";
import { ExtensionBridge } from "./extension-bridge";

const PORT = parseInt(process.env.CURSOR_BROWSER_PORT || "9222");

// Bridge to communicate with Chrome extension
const bridge = new ExtensionBridge(PORT);

// Create MCP server
const server = new Server(
  {
    name: "cursor-browser",
    version: "1.0.0",
  },
  {
    capabilities: {
      tools: {},
    },
  }
);

// Handle tool listing
server.setRequestHandler(ListToolsRequestSchema, async () => {
  return { tools: toolDefinitions };
});

// Handle tool calls
server.setRequestHandler(CallToolRequestSchema, async (request) => {
  const { name, arguments: args } = request.params;

  try {
    const result = await handleToolCall(bridge, name, args || {});
    return {
      content: Array.isArray(result) ? result : [{ type: "text", text: JSON.stringify(result, null, 2) }],
    };
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    return {
      content: [{ type: "text", text: `Error: ${message}` }],
      isError: true,
    };
  }
});

// Start the server
async function main() {
  // Start HTTP server for extension communication
  await bridge.start();
  console.error(`Extension bridge listening on port ${PORT}`);

  // Connect MCP transport
  const transport = new StdioServerTransport();
  await server.connect(transport);
  console.error("MCP server connected via stdio");
}

main().catch((error) => {
  console.error("Failed to start server:", error);
  process.exit(1);
});
