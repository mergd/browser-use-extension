// MCP Tool definitions and handlers
import type { ExtensionBridge } from "../extension-bridge";
import type { Tool } from "@modelcontextprotocol/sdk/types.js";

// Tool definitions matching Claude-in-Chrome interface
export const toolDefinitions: Tool[] = [
  {
    name: "tabs_context_mcp",
    description:
      "Get context information about the current MCP tab group. Returns all tab IDs inside the group if it exists. CRITICAL: You must get the context at least once before using other browser automation tools so you know what tabs exist.",
    inputSchema: {
      type: "object",
      properties: {
        createIfEmpty: {
          type: "boolean",
          description:
            "Creates a new MCP tab group if none exists, creates a new Window with a new tab group containing an empty tab.",
        },
      },
    },
  },
  {
    name: "tabs_create_mcp",
    description: "Creates a new empty tab in the MCP tab group.",
    inputSchema: {
      type: "object",
      properties: {},
    },
  },
  {
    name: "navigate",
    description:
      'Navigate to a URL, or go forward/back in browser history. Use "forward" to go forward in history or "back" to go back in history.',
    inputSchema: {
      type: "object",
      properties: {
        tabId: {
          type: "number",
          description: "Tab ID to navigate. Use tabs_context_mcp first if you don't have a valid tab ID.",
        },
        url: {
          type: "string",
          description: 'The URL to navigate to. Can be "forward" or "back" for history navigation.',
        },
      },
      required: ["url", "tabId"],
    },
  },
  {
    name: "read_page",
    description:
      "Get an accessibility tree representation of elements on the page. By default returns all elements including non-visible ones.",
    inputSchema: {
      type: "object",
      properties: {
        tabId: {
          type: "number",
          description: "Tab ID to read from.",
        },
        depth: {
          type: "number",
          description: "Maximum depth of the tree to traverse (default: 15).",
        },
        filter: {
          type: "string",
          enum: ["interactive", "all"],
          description: 'Filter elements: "interactive" for buttons/links/inputs only, "all" for all elements.',
        },
        ref_id: {
          type: "string",
          description: "Reference ID of a parent element to read. Will return the specified element and all its children.",
        },
      },
      required: ["tabId"],
    },
  },
  {
    name: "find",
    description:
      'Find elements on the page using natural language. Can search for elements by their purpose (e.g., "search bar", "login button") or by text content.',
    inputSchema: {
      type: "object",
      properties: {
        query: {
          type: "string",
          description: 'Natural language description of what to find (e.g., "search bar", "add to cart button").',
        },
        tabId: {
          type: "number",
          description: "Tab ID to search in.",
        },
      },
      required: ["query", "tabId"],
    },
  },
  {
    name: "form_input",
    description: "Set values in form elements using element reference ID from the read_page tool.",
    inputSchema: {
      type: "object",
      properties: {
        ref: {
          type: "string",
          description: 'Element reference ID from the read_page tool (e.g., "ref_1", "ref_2").',
        },
        tabId: {
          type: "number",
          description: "Tab ID to set form value in.",
        },
        value: {
          description: "The value to set. For checkboxes use boolean, for selects use option value or text.",
        },
      },
      required: ["ref", "value", "tabId"],
    },
  },
  {
    name: "computer",
    description:
      "Use a mouse and keyboard to interact with a web browser, and take screenshots.",
    inputSchema: {
      type: "object",
      properties: {
        action: {
          type: "string",
          enum: [
            "left_click",
            "right_click",
            "double_click",
            "triple_click",
            "type",
            "screenshot",
            "wait",
            "scroll",
            "key",
            "left_click_drag",
            "zoom",
            "scroll_to",
            "hover",
          ],
          description: "The action to perform.",
        },
        tabId: {
          type: "number",
          description: "Tab ID to execute the action on.",
        },
        coordinate: {
          type: "array",
          items: { type: "number" },
          minItems: 2,
          maxItems: 2,
          description: "(x, y): The coordinates for click, scroll, etc.",
        },
        text: {
          type: "string",
          description: "The text to type or keys to press.",
        },
        duration: {
          type: "number",
          description: "The number of seconds to wait (for wait action).",
        },
        scroll_direction: {
          type: "string",
          enum: ["up", "down", "left", "right"],
          description: "The direction to scroll.",
        },
        scroll_amount: {
          type: "number",
          description: "The number of scroll wheel ticks (1-10).",
        },
        ref: {
          type: "string",
          description: "Element reference ID for scroll_to action or as alternative to coordinates for clicks.",
        },
        modifiers: {
          type: "string",
          description: 'Modifier keys for click actions (e.g., "ctrl", "shift", "alt", "cmd").',
        },
        region: {
          type: "array",
          items: { type: "number" },
          minItems: 4,
          maxItems: 4,
          description: "(x0, y0, x1, y1): The rectangular region for zoom action.",
        },
        start_coordinate: {
          type: "array",
          items: { type: "number" },
          minItems: 2,
          maxItems: 2,
          description: "(x, y): Starting coordinates for left_click_drag.",
        },
        repeat: {
          type: "number",
          description: "Number of times to repeat the key sequence (for key action).",
        },
      },
      required: ["action", "tabId"],
    },
  },
  {
    name: "javascript_tool",
    description:
      "Execute JavaScript code in the context of the current page. The code runs in the page's context and can interact with the DOM.",
    inputSchema: {
      type: "object",
      properties: {
        action: {
          type: "string",
          description: "Must be set to 'javascript_exec'.",
        },
        tabId: {
          type: "number",
          description: "Tab ID to execute the code in.",
        },
        text: {
          type: "string",
          description: "The JavaScript code to execute.",
        },
      },
      required: ["action", "text", "tabId"],
    },
  },
  {
    name: "get_page_text",
    description:
      "Extract raw text content from the page, prioritizing article content. Ideal for reading articles, blog posts, or other text-heavy pages.",
    inputSchema: {
      type: "object",
      properties: {
        tabId: {
          type: "number",
          description: "Tab ID to extract text from.",
        },
      },
      required: ["tabId"],
    },
  },
  {
    name: "resize_window",
    description: "Resize the current browser window to specified dimensions.",
    inputSchema: {
      type: "object",
      properties: {
        tabId: {
          type: "number",
          description: "Tab ID to get the window for.",
        },
        width: {
          type: "number",
          description: "Target window width in pixels.",
        },
        height: {
          type: "number",
          description: "Target window height in pixels.",
        },
      },
      required: ["width", "height", "tabId"],
    },
  },
  {
    name: "read_console_messages",
    description:
      "Read browser console messages (console.log, console.error, console.warn, etc.) from a specific tab.",
    inputSchema: {
      type: "object",
      properties: {
        tabId: {
          type: "number",
          description: "Tab ID to read console messages from.",
        },
        pattern: {
          type: "string",
          description: "Regex pattern to filter console messages.",
        },
        onlyErrors: {
          type: "boolean",
          description: "If true, only return error and exception messages.",
        },
        limit: {
          type: "number",
          description: "Maximum number of messages to return (default: 100).",
        },
        clear: {
          type: "boolean",
          description: "If true, clear the console messages after reading.",
        },
      },
      required: ["tabId"],
    },
  },
  {
    name: "read_network_requests",
    description: "Read HTTP network requests from a specific tab.",
    inputSchema: {
      type: "object",
      properties: {
        tabId: {
          type: "number",
          description: "Tab ID to read network requests from.",
        },
        urlPattern: {
          type: "string",
          description: "Optional URL pattern to filter requests.",
        },
        limit: {
          type: "number",
          description: "Maximum number of requests to return (default: 100).",
        },
        clear: {
          type: "boolean",
          description: "If true, clear the network requests after reading.",
        },
      },
      required: ["tabId"],
    },
  },
  {
    name: "gif_creator",
    description:
      "Manage GIF recording and export for browser automation sessions. Control when to start/stop recording browser actions, then export as an animated GIF.",
    inputSchema: {
      type: "object",
      properties: {
        action: {
          type: "string",
          enum: ["start_recording", "stop_recording", "export", "clear"],
          description: "Action to perform.",
        },
        tabId: {
          type: "number",
          description: "Tab ID to identify which tab group this operation applies to.",
        },
        download: {
          type: "boolean",
          description: "Set this to true for the 'export' action to download the GIF.",
        },
        filename: {
          type: "string",
          description: "Optional filename for exported GIF.",
        },
        options: {
          type: "object",
          properties: {
            showClickIndicators: { type: "boolean" },
            showDragPaths: { type: "boolean" },
            showActionLabels: { type: "boolean" },
            showProgressBar: { type: "boolean" },
            showWatermark: { type: "boolean" },
            quality: { type: "number" },
          },
          description: "Optional GIF enhancement options.",
        },
      },
      required: ["action", "tabId"],
    },
  },
  {
    name: "upload_image",
    description:
      "Upload a previously captured screenshot or user-uploaded image to a file input or drag & drop target.",
    inputSchema: {
      type: "object",
      properties: {
        imageId: {
          type: "string",
          description: "ID of a previously captured screenshot or a user-uploaded image.",
        },
        tabId: {
          type: "number",
          description: "Tab ID where the target element is located.",
        },
        ref: {
          type: "string",
          description: "Element reference ID for file inputs.",
        },
        coordinate: {
          type: "array",
          items: { type: "number" },
          description: "Viewport coordinates [x, y] for drag & drop.",
        },
        filename: {
          type: "string",
          description: 'Optional filename for the uploaded file (default: "image.png").',
        },
      },
      required: ["imageId", "tabId"],
    },
  },
  {
    name: "update_plan",
    description:
      "Present a plan to the user for approval before taking actions. The user will see the domains you intend to visit and your approach.",
    inputSchema: {
      type: "object",
      properties: {
        domains: {
          type: "array",
          items: { type: "string" },
          description: "List of domains you will visit.",
        },
        approach: {
          type: "array",
          items: { type: "string" },
          description: "High-level description of what you will do.",
        },
      },
      required: ["domains", "approach"],
    },
  },
];

// Map tool names to extension message types
const toolToMessageType: Record<string, string> = {
  tabs_context_mcp: "tabs_context",
  tabs_create_mcp: "tabs_create",
  navigate: "navigate",
  read_page: "read_page",
  find: "find",
  form_input: "form_input",
  computer: "computer",
  javascript_tool: "javascript",
  get_page_text: "get_page_text",
  resize_window: "resize_window",
  read_console_messages: "read_console",
  read_network_requests: "read_network",
  gif_creator: "gif_action",
  upload_image: "upload_image",
  update_plan: "update_plan",
};

export async function handleToolCall(
  bridge: ExtensionBridge,
  toolName: string,
  args: Record<string, unknown>
): Promise<unknown> {
  const messageType = toolToMessageType[toolName];

  if (!messageType) {
    throw new Error(`Unknown tool: ${toolName}`);
  }

  // Special handling for update_plan - just return success since this is informational
  if (toolName === "update_plan") {
    return {
      content: [
        {
          type: "text",
          text: `Plan presented to user:\nDomains: ${(args.domains as string[]).join(", ")}\nApproach:\n${(args.approach as string[]).map((s, i) => `${i + 1}. ${s}`).join("\n")}`,
        },
      ],
    };
  }

  // Check if extension is connected
  if (!bridge.isConnected()) {
    throw new Error(
      "Chrome extension is not connected. Please ensure the Cursor Browser extension is installed and enabled in Chrome."
    );
  }

  // Send command to extension and wait for response
  const result = await bridge.sendCommand(messageType as any, args);

  // Handle screenshot results - return as image content
  if (toolName === "computer" && args.action === "screenshot") {
    const { image } = result as { image: string };
    return [
      {
        type: "image",
        data: image,
        mimeType: "image/png",
      },
    ];
  }

  if (toolName === "computer" && args.action === "zoom") {
    const { image } = result as { image: string };
    return [
      {
        type: "image",
        data: image,
        mimeType: "image/png",
      },
    ];
  }

  if (toolName === "gif_creator" && args.action === "export") {
    const { image, frameCount } = result as { image: string; frameCount: number };
    return [
      {
        type: "text",
        text: `Exported GIF with ${frameCount} frames`,
      },
      {
        type: "image",
        data: image,
        mimeType: "image/gif",
      },
    ];
  }

  return result;
}
