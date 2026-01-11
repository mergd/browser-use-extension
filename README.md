# Cursor Browser

A Chrome extension + MCP server that provides browser automation capabilities compatible with Claude Code's interface. Use it with Cursor, Claude Code, or any MCP-compatible client.

## Quick Start

### 1. Install Dependencies

```bash
bun install
```

### 2. Build the Extension

```bash
bun run build
```

### 3. Load the Extension in Chrome

1. Open Chrome and go to `chrome://extensions/`
2. Enable **Developer mode** (toggle in top right)
3. Click **Load unpacked**
4. Select the `dist/extension` folder

### 4. Configure Your MCP Client

Add to your MCP configuration:

**Cursor** (`~/.cursor/mcp.json`):
```json
{
  "mcpServers": {
    "browser": {
      "command": "bun",
      "args": ["/path/to/cursor-browser/native-host/index.ts"]
    }
  }
}
```

**Claude Code** (`.mcp.json` or settings):
```json
{
  "mcpServers": {
    "browser": {
      "command": "bun",
      "args": ["/path/to/cursor-browser/native-host/index.ts"]
    }
  }
}
```

### 5. Start Using

The extension will connect to the MCP server automatically. You can now use browser automation tools in your MCP client.

## Available Tools

| Tool | Description |
|------|-------------|
| `tabs_context_mcp` | Get info about current tab group |
| `tabs_create_mcp` | Create a new tab |
| `navigate` | Navigate to URL or go back/forward |
| `read_page` | Get accessibility tree of page elements |
| `find` | Find elements by natural language description |
| `form_input` | Fill form fields |
| `computer` | Click, type, screenshot, scroll, drag |
| `javascript_tool` | Execute JavaScript in page context |
| `get_page_text` | Extract text content from page |
| `resize_window` | Resize browser window |
| `read_console_messages` | Read browser console logs |
| `read_network_requests` | Read network requests |
| `gif_creator` | Record and export GIFs |
| `upload_image` | Upload images to file inputs |

## Development

```bash
# Run MCP server in watch mode
bun run dev

# Build extension
bun run build
```

## Architecture

```
MCP Client <-- stdio --> MCP Server (HTTP on :9222)
                              ^
                              | HTTP/SSE
                              v
                         Chrome Extension
```

The MCP server communicates with the Chrome extension via HTTP:
- Extension connects via Server-Sent Events to receive commands
- Extension posts responses back via HTTP

## Troubleshooting

**Extension not connecting?**
- Make sure the MCP server is running (`bun run start`)
- Check that port 9222 is available
- Look at the extension's service worker console for errors

**Tools not working?**
- Ensure the tab belongs to the MCP tab group
- Check for permission errors in the extension console

## License

MIT
