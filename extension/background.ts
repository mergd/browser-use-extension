// Background service worker - communicates with MCP server via HTTP/SSE

import type {
  RequestMessage,
  ResponseMessage,
  TabsContextResult,
  TabInfo,
  AXNode,
  ComputerParams,
  ConsoleMessage,
  NetworkRequest,
} from "../shared/protocol";

const MCP_SERVER_URL = "http://localhost:9222";

// State management
let eventSource: EventSource | null = null;
let connected = false;
let mcpTabGroupId: number | null = null;
let mcpTabs = new Set<number>();

// Console and network monitoring
let consoleMessages = new Map<number, ConsoleMessage[]>();
let networkRequests = new Map<number, NetworkRequest[]>();
let debuggerAttached = new Set<number>();

// GIF recording state
let gifRecording = new Map<number, { frames: string[]; recording: boolean }>();

// Element reference storage (per tab)
let elementRefs = new Map<number, Map<string, { selector: string; frameId?: number }>>();
let refCounter = 0;

// Connect to MCP server via SSE
function connectToMcpServer() {
  if (eventSource) {
    eventSource.close();
  }

  try {
    eventSource = new EventSource(`${MCP_SERVER_URL}/events`);

    eventSource.onopen = () => {
      console.log("Connected to MCP server");
      connected = true;
    };

    eventSource.onmessage = async (event) => {
      try {
        const message = JSON.parse(event.data) as RequestMessage;
        await handleMessage(message);
      } catch (error) {
        console.error("Error handling message:", error);
      }
    };

    eventSource.onerror = (error) => {
      console.log("SSE connection error, reconnecting...");
      connected = false;
      eventSource?.close();
      eventSource = null;
      // Try to reconnect after a delay
      setTimeout(connectToMcpServer, 2000);
    };
  } catch (error) {
    console.error("Failed to connect to MCP server:", error);
    setTimeout(connectToMcpServer, 2000);
  }
}

// Send response to MCP server
async function sendResponse(response: ResponseMessage) {
  try {
    await fetch(`${MCP_SERVER_URL}/response`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(response),
    });
  } catch (error) {
    console.error("Failed to send response:", error);
  }
}

// Handle messages from MCP server
async function handleMessage(message: RequestMessage) {
  const { id, type, params } = message;

  try {
    let result: unknown;

    switch (type) {
      case "tabs_context":
        result = await handleTabsContext(params as { createIfEmpty?: boolean });
        break;

      case "tabs_create":
        result = await handleTabsCreate();
        break;

      case "navigate":
        result = await handleNavigate(params as { tabId: number; url: string });
        break;

      case "read_page":
        result = await handleReadPage(params as any);
        break;

      case "find":
        result = await handleFind(params as { tabId: number; query: string });
        break;

      case "form_input":
        result = await handleFormInput(params as any);
        break;

      case "computer":
        result = await handleComputer(params as ComputerParams);
        break;

      case "javascript":
        result = await handleJavaScript(params as { tabId: number; text: string });
        break;

      case "get_page_text":
        result = await handleGetPageText(params as { tabId: number });
        break;

      case "resize_window":
        result = await handleResizeWindow(params as { tabId: number; width: number; height: number });
        break;

      case "read_console":
        result = await handleReadConsole(params as any);
        break;

      case "read_network":
        result = await handleReadNetwork(params as any);
        break;

      case "gif_action":
        result = await handleGifAction(params as any);
        break;

      case "upload_image":
        result = await handleUploadImage(params as any);
        break;

      default:
        throw new Error(`Unknown message type: ${type}`);
    }

    sendResponse({ id, type, success: true, result });
  } catch (error) {
    sendResponse({
      id,
      type,
      success: false,
      error: error instanceof Error ? error.message : String(error),
    });
  }
}

// Tab management
async function handleTabsContext(params: { createIfEmpty?: boolean }): Promise<TabsContextResult> {
  // Get existing MCP tabs
  const tabs: TabInfo[] = [];

  for (const tabId of mcpTabs) {
    try {
      const tab = await chrome.tabs.get(tabId);
      tabs.push({
        id: tab.id!,
        url: tab.url || "",
        title: tab.title || "",
        groupId: tab.groupId,
      });
    } catch {
      // Tab no longer exists
      mcpTabs.delete(tabId);
    }
  }

  // Create new tab group if empty and requested
  if (tabs.length === 0 && params.createIfEmpty) {
    const tab = await chrome.tabs.create({ url: "about:blank" });
    mcpTabs.add(tab.id!);

    // Create tab group
    mcpTabGroupId = await chrome.tabs.group({ tabIds: [tab.id!] });
    await chrome.tabGroups.update(mcpTabGroupId, { title: "MCP", color: "blue" });

    tabs.push({
      id: tab.id!,
      url: tab.url || "",
      title: tab.title || "",
      groupId: mcpTabGroupId,
    });
  }

  return { tabs, groupId: mcpTabGroupId ?? undefined };
}

async function handleTabsCreate(): Promise<TabInfo> {
  const tab = await chrome.tabs.create({ url: "about:blank" });
  mcpTabs.add(tab.id!);

  // Add to existing group if we have one
  if (mcpTabGroupId !== null) {
    await chrome.tabs.group({ tabIds: [tab.id!], groupId: mcpTabGroupId });
  }

  return {
    id: tab.id!,
    url: tab.url || "",
    title: tab.title || "",
    groupId: mcpTabGroupId ?? undefined,
  };
}

// Navigation
async function handleNavigate(params: { tabId: number; url: string }): Promise<{ url: string }> {
  const { tabId, url } = params;

  if (url === "back") {
    await chrome.tabs.goBack(tabId);
  } else if (url === "forward") {
    await chrome.tabs.goForward(tabId);
  } else {
    // Normalize URL
    let normalizedUrl = url;
    if (!url.startsWith("http://") && !url.startsWith("https://") && !url.startsWith("about:")) {
      normalizedUrl = `https://${url}`;
    }
    await chrome.tabs.update(tabId, { url: normalizedUrl });
  }

  // Wait for navigation to complete
  await new Promise<void>((resolve) => {
    const listener = (updatedTabId: number, changeInfo: chrome.tabs.TabChangeInfo) => {
      if (updatedTabId === tabId && changeInfo.status === "complete") {
        chrome.tabs.onUpdated.removeListener(listener);
        resolve();
      }
    };
    chrome.tabs.onUpdated.addListener(listener);

    // Timeout after 30 seconds
    setTimeout(() => {
      chrome.tabs.onUpdated.removeListener(listener);
      resolve();
    }, 30000);
  });

  const tab = await chrome.tabs.get(tabId);
  return { url: tab.url || "" };
}

// Read page accessibility tree
async function handleReadPage(params: {
  tabId: number;
  depth?: number;
  filter?: "interactive" | "all";
  ref_id?: string;
}): Promise<{ tree: AXNode; truncated?: boolean }> {
  const { tabId, depth = 15, filter = "all", ref_id } = params;

  const result = await chrome.scripting.executeScript({
    target: { tabId },
    func: buildAccessibilityTree,
    args: [depth, filter, ref_id],
  });

  const tree = result[0]?.result;

  // Store element refs
  if (tree) {
    storeElementRefs(tabId, tree);
  }

  return { tree };
}

// Injected function to build accessibility tree
function buildAccessibilityTree(
  maxDepth: number,
  filter: "interactive" | "all",
  startRef?: string
): AXNode | null {
  const refMap = new Map<string, Element>();
  let refCounter = 0;

  function generateRef(): string {
    return `ref_${refCounter++}`;
  }

  function getRole(el: Element): string {
    // Check explicit ARIA role
    const ariaRole = el.getAttribute("role");
    if (ariaRole) return ariaRole;

    // Infer from tag name
    const tag = el.tagName.toLowerCase();
    const roleMap: Record<string, string> = {
      a: "link",
      button: "button",
      input: el.getAttribute("type") || "textbox",
      select: "combobox",
      textarea: "textbox",
      img: "image",
      h1: "heading",
      h2: "heading",
      h3: "heading",
      h4: "heading",
      h5: "heading",
      h6: "heading",
      nav: "navigation",
      main: "main",
      header: "banner",
      footer: "contentinfo",
      article: "article",
      section: "region",
      aside: "complementary",
      ul: "list",
      ol: "list",
      li: "listitem",
      table: "table",
      tr: "row",
      td: "cell",
      th: "columnheader",
      form: "form",
      dialog: "dialog",
    };

    return roleMap[tag] || "generic";
  }

  function getAccessibleName(el: Element): string {
    // Check aria-label
    const ariaLabel = el.getAttribute("aria-label");
    if (ariaLabel) return ariaLabel;

    // Check aria-labelledby
    const labelledBy = el.getAttribute("aria-labelledby");
    if (labelledBy) {
      const labelEl = document.getElementById(labelledBy);
      if (labelEl) return labelEl.textContent?.trim() || "";
    }

    // Check for label element (for inputs)
    if (el instanceof HTMLInputElement || el instanceof HTMLSelectElement || el instanceof HTMLTextAreaElement) {
      const id = el.id;
      if (id) {
        const label = document.querySelector(`label[for="${id}"]`);
        if (label) return label.textContent?.trim() || "";
      }
    }

    // Use text content for simple elements
    const tag = el.tagName.toLowerCase();
    if (["button", "a", "label", "h1", "h2", "h3", "h4", "h5", "h6"].includes(tag)) {
      return el.textContent?.trim() || "";
    }

    // Use alt text for images
    if (el instanceof HTMLImageElement) {
      return el.alt || "";
    }

    // Use placeholder for inputs
    if (el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement) {
      return el.placeholder || "";
    }

    return "";
  }

  function isInteractive(el: Element): boolean {
    const tag = el.tagName.toLowerCase();
    const interactiveTags = ["a", "button", "input", "select", "textarea"];
    if (interactiveTags.includes(tag)) return true;

    const role = el.getAttribute("role");
    const interactiveRoles = ["button", "link", "textbox", "checkbox", "radio", "combobox", "menuitem"];
    if (role && interactiveRoles.includes(role)) return true;

    if (el.hasAttribute("onclick") || el.hasAttribute("tabindex")) return true;

    return false;
  }

  function isVisible(el: Element): boolean {
    const style = window.getComputedStyle(el);
    if (style.display === "none" || style.visibility === "hidden") return false;
    if (parseFloat(style.opacity) === 0) return false;

    const rect = el.getBoundingClientRect();
    if (rect.width === 0 && rect.height === 0) return false;

    return true;
  }

  function traverse(el: Element, depth: number): AXNode | null {
    if (depth > maxDepth) return null;
    if (!isVisible(el)) return null;
    if (filter === "interactive" && !isInteractive(el)) {
      // Still traverse children for interactive filter
      const children: AXNode[] = [];
      for (const child of el.children) {
        const childNode = traverse(child, depth);
        if (childNode) {
          if (childNode.children) {
            children.push(...childNode.children);
          } else if (childNode.role !== "generic" || childNode.name) {
            children.push(childNode);
          }
        }
      }
      if (children.length === 1) return children[0];
      if (children.length > 1) {
        return { role: "group", name: "", ref: generateRef(), children };
      }
      return null;
    }

    const ref = generateRef();
    refMap.set(ref, el);

    const node: AXNode = {
      role: getRole(el),
      name: getAccessibleName(el),
      ref,
    };

    // Add value for form elements
    if (el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement) {
      node.value = el.value;
    }
    if (el instanceof HTMLSelectElement) {
      node.value = el.options[el.selectedIndex]?.text || "";
    }

    // Add state
    if (el instanceof HTMLInputElement) {
      if (el.type === "checkbox" || el.type === "radio") {
        node.checked = el.checked;
      }
      node.disabled = el.disabled;
    }

    // Add children
    const children: AXNode[] = [];
    for (const child of el.children) {
      const childNode = traverse(child, depth + 1);
      if (childNode) children.push(childNode);
    }
    if (children.length > 0) {
      node.children = children;
    }

    return node;
  }

  // Start from specified ref or document body
  const startEl = startRef
    ? document.querySelector(`[data-cursor-ref="${startRef}"]`) || document.body
    : document.body;

  return traverse(startEl, 0);
}

function storeElementRefs(tabId: number, node: AXNode) {
  // Element refs are generated in the content script
  // We store the mapping here for later use
  if (!elementRefs.has(tabId)) {
    elementRefs.set(tabId, new Map());
  }
  // The refs are ephemeral and regenerated each time read_page is called
}

// Find elements by natural language
async function handleFind(params: { tabId: number; query: string }): Promise<{ elements: any[] }> {
  const { tabId, query } = params;

  const result = await chrome.scripting.executeScript({
    target: { tabId },
    func: findElements,
    args: [query],
  });

  return { elements: result[0]?.result || [] };
}

function findElements(query: string): any[] {
  const results: any[] = [];
  const queryLower = query.toLowerCase();
  let refCounter = 0;

  function generateRef(): string {
    return `ref_${refCounter++}`;
  }

  function matchesQuery(el: Element): boolean {
    // Check text content
    const text = el.textContent?.toLowerCase() || "";
    if (text.includes(queryLower)) return true;

    // Check aria-label
    const ariaLabel = el.getAttribute("aria-label")?.toLowerCase() || "";
    if (ariaLabel.includes(queryLower)) return true;

    // Check placeholder
    if (el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement) {
      const placeholder = el.placeholder?.toLowerCase() || "";
      if (placeholder.includes(queryLower)) return true;
    }

    // Check role
    const role = el.getAttribute("role")?.toLowerCase() || "";
    if (role.includes(queryLower)) return true;

    // Check common attributes
    const title = el.getAttribute("title")?.toLowerCase() || "";
    if (title.includes(queryLower)) return true;

    const alt = el.getAttribute("alt")?.toLowerCase() || "";
    if (alt.includes(queryLower)) return true;

    return false;
  }

  function traverse(el: Element) {
    if (matchesQuery(el)) {
      const ref = generateRef();
      (el as any).__cursorRef = ref;

      results.push({
        ref,
        role: el.getAttribute("role") || el.tagName.toLowerCase(),
        name: el.getAttribute("aria-label") || el.textContent?.trim().slice(0, 100) || "",
        tag: el.tagName.toLowerCase(),
      });

      if (results.length >= 20) return; // Limit results
    }

    for (const child of el.children) {
      if (results.length >= 20) return;
      traverse(child);
    }
  }

  traverse(document.body);
  return results;
}

// Form input
async function handleFormInput(params: { tabId: number; ref: string; value: string | boolean | number }): Promise<{ success: boolean }> {
  const { tabId, ref, value } = params;

  await chrome.scripting.executeScript({
    target: { tabId },
    func: setFormValue,
    args: [ref, value],
  });

  return { success: true };
}

function setFormValue(ref: string, value: string | boolean | number) {
  // Find element by ref
  const refNum = parseInt(ref.replace("ref_", ""));
  let found: Element | null = null;
  let counter = 0;

  function findByRef(el: Element): Element | null {
    if ((el as any).__cursorRef === ref) return el;
    if (counter++ === refNum) {
      // Fallback: use DOM order
      return el;
    }
    for (const child of el.children) {
      const result = findByRef(child);
      if (result) return result;
    }
    return null;
  }

  found = findByRef(document.body);
  if (!found) {
    throw new Error(`Element with ref ${ref} not found`);
  }

  if (found instanceof HTMLInputElement) {
    if (found.type === "checkbox" || found.type === "radio") {
      found.checked = Boolean(value);
    } else {
      found.value = String(value);
    }
    found.dispatchEvent(new Event("input", { bubbles: true }));
    found.dispatchEvent(new Event("change", { bubbles: true }));
  } else if (found instanceof HTMLTextAreaElement) {
    found.value = String(value);
    found.dispatchEvent(new Event("input", { bubbles: true }));
    found.dispatchEvent(new Event("change", { bubbles: true }));
  } else if (found instanceof HTMLSelectElement) {
    found.value = String(value);
    found.dispatchEvent(new Event("change", { bubbles: true }));
  }
}

// Computer actions
async function handleComputer(params: ComputerParams): Promise<any> {
  const { tabId, action } = params;

  switch (action) {
    case "screenshot":
      return await captureScreenshot(tabId);

    case "left_click":
    case "right_click":
    case "double_click":
    case "triple_click":
      return await performClick(tabId, action, params.coordinate, params.ref, params.modifiers);

    case "type":
      return await performType(tabId, params.text || "");

    case "key":
      return await performKey(tabId, params.text || "", params.repeat);

    case "scroll":
      return await performScroll(tabId, params.coordinate, params.scroll_direction, params.scroll_amount);

    case "scroll_to":
      return await performScrollTo(tabId, params.ref);

    case "wait":
      await new Promise((resolve) => setTimeout(resolve, (params.duration || 1) * 1000));
      return { waited: params.duration || 1 };

    case "hover":
      return await performHover(tabId, params.coordinate, params.ref);

    case "left_click_drag":
      return await performDrag(tabId, params.start_coordinate, params.coordinate);

    case "zoom":
      return await captureRegion(tabId, params.region);

    default:
      throw new Error(`Unknown action: ${action}`);
  }
}

async function captureScreenshot(tabId: number): Promise<{ image: string }> {
  // Capture visible tab
  const dataUrl = await chrome.tabs.captureVisibleTab({ format: "png" });
  const base64 = dataUrl.replace(/^data:image\/png;base64,/, "");
  return { image: base64 };
}

async function captureRegion(tabId: number, region?: [number, number, number, number]): Promise<{ image: string }> {
  if (!region) {
    return captureScreenshot(tabId);
  }

  // Capture full screenshot then crop
  const dataUrl = await chrome.tabs.captureVisibleTab({ format: "png" });

  // Use offscreen document to crop
  // For now, return full screenshot
  const base64 = dataUrl.replace(/^data:image\/png;base64,/, "");
  return { image: base64 };
}

async function performClick(
  tabId: number,
  action: string,
  coordinate?: [number, number],
  ref?: string,
  modifiers?: string
): Promise<{ clicked: boolean }> {
  await chrome.scripting.executeScript({
    target: { tabId },
    func: simulateClick,
    args: [action, coordinate, ref, modifiers],
  });

  return { clicked: true };
}

function simulateClick(
  action: string,
  coordinate?: [number, number],
  ref?: string,
  modifiers?: string
) {
  let target: Element | null = null;

  if (coordinate) {
    target = document.elementFromPoint(coordinate[0], coordinate[1]);
  } else if (ref) {
    // Find by ref
    target = document.querySelector(`[data-cursor-ref="${ref}"]`);
    if (!target) {
      // Fallback to finding by __cursorRef
      const find = (el: Element): Element | null => {
        if ((el as any).__cursorRef === ref) return el;
        for (const child of el.children) {
          const result = find(child);
          if (result) return result;
        }
        return null;
      };
      target = find(document.body);
    }
  }

  if (!target) {
    throw new Error("No element found at coordinates or ref");
  }

  const rect = target.getBoundingClientRect();
  const x = coordinate ? coordinate[0] : rect.left + rect.width / 2;
  const y = coordinate ? coordinate[1] : rect.top + rect.height / 2;

  const eventInit: MouseEventInit = {
    bubbles: true,
    cancelable: true,
    clientX: x,
    clientY: y,
    ctrlKey: modifiers?.includes("ctrl") || false,
    shiftKey: modifiers?.includes("shift") || false,
    altKey: modifiers?.includes("alt") || false,
    metaKey: modifiers?.includes("cmd") || modifiers?.includes("meta") || false,
  };

  if (action === "right_click") {
    target.dispatchEvent(new MouseEvent("contextmenu", eventInit));
  } else {
    target.dispatchEvent(new MouseEvent("mousedown", eventInit));
    target.dispatchEvent(new MouseEvent("mouseup", eventInit));
    target.dispatchEvent(new MouseEvent("click", eventInit));

    if (action === "double_click") {
      target.dispatchEvent(new MouseEvent("dblclick", eventInit));
    } else if (action === "triple_click") {
      // Select all text in element
      const selection = window.getSelection();
      const range = document.createRange();
      range.selectNodeContents(target);
      selection?.removeAllRanges();
      selection?.addRange(range);
    }
  }
}

async function performType(tabId: number, text: string): Promise<{ typed: boolean }> {
  await chrome.scripting.executeScript({
    target: { tabId },
    func: simulateType,
    args: [text],
  });

  return { typed: true };
}

function simulateType(text: string) {
  const activeEl = document.activeElement;
  if (!activeEl) return;

  if (activeEl instanceof HTMLInputElement || activeEl instanceof HTMLTextAreaElement) {
    activeEl.value += text;
    activeEl.dispatchEvent(new Event("input", { bubbles: true }));
  } else if (activeEl.isContentEditable) {
    document.execCommand("insertText", false, text);
  } else {
    // Try to type into focused element
    for (const char of text) {
      activeEl.dispatchEvent(
        new KeyboardEvent("keydown", { key: char, bubbles: true })
      );
      activeEl.dispatchEvent(
        new KeyboardEvent("keypress", { key: char, bubbles: true })
      );
      activeEl.dispatchEvent(
        new KeyboardEvent("keyup", { key: char, bubbles: true })
      );
    }
  }
}

async function performKey(tabId: number, keys: string, repeat?: number): Promise<{ pressed: boolean }> {
  await chrome.scripting.executeScript({
    target: { tabId },
    func: simulateKey,
    args: [keys, repeat || 1],
  });

  return { pressed: true };
}

function simulateKey(keys: string, repeat: number) {
  const keyList = keys.split(" ");

  for (let i = 0; i < repeat; i++) {
    for (const key of keyList) {
      const parts = key.split("+");
      const mainKey = parts.pop() || "";
      const modifiers = parts;

      const eventInit: KeyboardEventInit = {
        key: mainKey,
        code: mainKey,
        bubbles: true,
        cancelable: true,
        ctrlKey: modifiers.includes("ctrl"),
        shiftKey: modifiers.includes("shift"),
        altKey: modifiers.includes("alt"),
        metaKey: modifiers.includes("cmd") || modifiers.includes("meta"),
      };

      const target = document.activeElement || document.body;
      target.dispatchEvent(new KeyboardEvent("keydown", eventInit));
      target.dispatchEvent(new KeyboardEvent("keypress", eventInit));
      target.dispatchEvent(new KeyboardEvent("keyup", eventInit));
    }
  }
}

async function performScroll(
  tabId: number,
  coordinate?: [number, number],
  direction?: string,
  amount?: number
): Promise<{ scrolled: boolean }> {
  await chrome.scripting.executeScript({
    target: { tabId },
    func: simulateScroll,
    args: [coordinate, direction || "down", amount || 3],
  });

  return { scrolled: true };
}

function simulateScroll(coordinate: [number, number] | undefined, direction: string, amount: number) {
  const scrollAmount = amount * 100;

  let target: Element | Window = window;
  if (coordinate) {
    const el = document.elementFromPoint(coordinate[0], coordinate[1]);
    if (el) target = el;
  }

  const options: ScrollToOptions = { behavior: "smooth" };

  switch (direction) {
    case "up":
      target.scrollBy({ top: -scrollAmount, ...options });
      break;
    case "down":
      target.scrollBy({ top: scrollAmount, ...options });
      break;
    case "left":
      target.scrollBy({ left: -scrollAmount, ...options });
      break;
    case "right":
      target.scrollBy({ left: scrollAmount, ...options });
      break;
  }
}

async function performScrollTo(tabId: number, ref?: string): Promise<{ scrolled: boolean }> {
  if (!ref) {
    throw new Error("ref is required for scroll_to action");
  }

  await chrome.scripting.executeScript({
    target: { tabId },
    func: scrollToElement,
    args: [ref],
  });

  return { scrolled: true };
}

function scrollToElement(ref: string) {
  const find = (el: Element): Element | null => {
    if ((el as any).__cursorRef === ref) return el;
    for (const child of el.children) {
      const result = find(child);
      if (result) return result;
    }
    return null;
  };

  const target = find(document.body);
  if (target) {
    target.scrollIntoView({ behavior: "smooth", block: "center" });
  }
}

async function performHover(
  tabId: number,
  coordinate?: [number, number],
  ref?: string
): Promise<{ hovered: boolean }> {
  await chrome.scripting.executeScript({
    target: { tabId },
    func: simulateHover,
    args: [coordinate, ref],
  });

  return { hovered: true };
}

function simulateHover(coordinate?: [number, number], ref?: string) {
  let target: Element | null = null;

  if (coordinate) {
    target = document.elementFromPoint(coordinate[0], coordinate[1]);
  } else if (ref) {
    const find = (el: Element): Element | null => {
      if ((el as any).__cursorRef === ref) return el;
      for (const child of el.children) {
        const result = find(child);
        if (result) return result;
      }
      return null;
    };
    target = find(document.body);
  }

  if (!target) return;

  const rect = target.getBoundingClientRect();
  const x = coordinate ? coordinate[0] : rect.left + rect.width / 2;
  const y = coordinate ? coordinate[1] : rect.top + rect.height / 2;

  target.dispatchEvent(
    new MouseEvent("mouseover", { bubbles: true, clientX: x, clientY: y })
  );
  target.dispatchEvent(
    new MouseEvent("mouseenter", { bubbles: true, clientX: x, clientY: y })
  );
}

async function performDrag(
  tabId: number,
  start?: [number, number],
  end?: [number, number]
): Promise<{ dragged: boolean }> {
  if (!start || !end) {
    throw new Error("start_coordinate and coordinate are required for drag");
  }

  await chrome.scripting.executeScript({
    target: { tabId },
    func: simulateDrag,
    args: [start, end],
  });

  return { dragged: true };
}

function simulateDrag(start: [number, number], end: [number, number]) {
  const startEl = document.elementFromPoint(start[0], start[1]);
  const endEl = document.elementFromPoint(end[0], end[1]);

  if (!startEl) return;

  startEl.dispatchEvent(
    new MouseEvent("mousedown", { bubbles: true, clientX: start[0], clientY: start[1] })
  );

  // Simulate movement
  const steps = 10;
  for (let i = 0; i <= steps; i++) {
    const x = start[0] + ((end[0] - start[0]) * i) / steps;
    const y = start[1] + ((end[1] - start[1]) * i) / steps;
    document.dispatchEvent(
      new MouseEvent("mousemove", { bubbles: true, clientX: x, clientY: y })
    );
  }

  (endEl || startEl).dispatchEvent(
    new MouseEvent("mouseup", { bubbles: true, clientX: end[0], clientY: end[1] })
  );
}

// JavaScript execution
async function handleJavaScript(params: { tabId: number; text: string }): Promise<{ result: any }> {
  const { tabId, text } = params;

  const result = await chrome.scripting.executeScript({
    target: { tabId },
    func: (code: string) => {
      return eval(code);
    },
    args: [text],
  });

  return { result: result[0]?.result };
}

// Get page text
async function handleGetPageText(params: { tabId: number }): Promise<{ text: string }> {
  const { tabId } = params;

  const result = await chrome.scripting.executeScript({
    target: { tabId },
    func: () => {
      // Try to get article content first
      const article = document.querySelector("article");
      if (article) {
        return article.textContent?.trim() || "";
      }

      // Fall back to main content
      const main = document.querySelector("main");
      if (main) {
        return main.textContent?.trim() || "";
      }

      // Fall back to body
      return document.body.textContent?.trim() || "";
    },
  });

  return { text: result[0]?.result || "" };
}

// Resize window
async function handleResizeWindow(params: { tabId: number; width: number; height: number }): Promise<{ resized: boolean }> {
  const { tabId, width, height } = params;

  const tab = await chrome.tabs.get(tabId);
  if (tab.windowId) {
    await chrome.windows.update(tab.windowId, { width, height });
  }

  return { resized: true };
}

// Console messages
async function handleReadConsole(params: {
  tabId: number;
  pattern?: string;
  onlyErrors?: boolean;
  limit?: number;
  clear?: boolean;
}): Promise<{ messages: ConsoleMessage[] }> {
  const { tabId, pattern, onlyErrors, limit = 100, clear } = params;

  // Ensure debugger is attached
  await attachDebugger(tabId);

  let messages = consoleMessages.get(tabId) || [];

  // Filter by pattern
  if (pattern) {
    const regex = new RegExp(pattern, "i");
    messages = messages.filter((m) => regex.test(m.text));
  }

  // Filter errors only
  if (onlyErrors) {
    messages = messages.filter((m) => m.level === "error" || m.level === "exception");
  }

  // Limit
  messages = messages.slice(-limit);

  // Clear if requested
  if (clear) {
    consoleMessages.set(tabId, []);
  }

  return { messages };
}

// Network requests
async function handleReadNetwork(params: {
  tabId: number;
  urlPattern?: string;
  limit?: number;
  clear?: boolean;
}): Promise<{ requests: NetworkRequest[] }> {
  const { tabId, urlPattern, limit = 100, clear } = params;

  // Ensure debugger is attached
  await attachDebugger(tabId);

  let requests = networkRequests.get(tabId) || [];

  // Filter by URL pattern
  if (urlPattern) {
    requests = requests.filter((r) => r.url.includes(urlPattern));
  }

  // Limit
  requests = requests.slice(-limit);

  // Clear if requested
  if (clear) {
    networkRequests.set(tabId, []);
  }

  return { requests };
}

async function attachDebugger(tabId: number) {
  if (debuggerAttached.has(tabId)) return;

  try {
    await chrome.debugger.attach({ tabId }, "1.3");
    debuggerAttached.add(tabId);

    // Enable console and network domains
    await chrome.debugger.sendCommand({ tabId }, "Console.enable");
    await chrome.debugger.sendCommand({ tabId }, "Network.enable");

    // Listen for console messages
    chrome.debugger.onEvent.addListener((source, method, params: any) => {
      if (source.tabId !== tabId) return;

      if (method === "Console.messageAdded") {
        const msg = params.message;
        const messages = consoleMessages.get(tabId) || [];
        messages.push({
          level: msg.level,
          text: msg.text,
          timestamp: Date.now(),
          url: msg.url,
          line: msg.line,
        });
        consoleMessages.set(tabId, messages);
      }

      if (method === "Network.requestWillBeSent") {
        const requests = networkRequests.get(tabId) || [];
        requests.push({
          url: params.request.url,
          method: params.request.method,
          type: params.type,
          timestamp: Date.now(),
        });
        networkRequests.set(tabId, requests);
      }

      if (method === "Network.responseReceived") {
        const requests = networkRequests.get(tabId) || [];
        const req = requests.find((r) => r.url === params.response.url);
        if (req) {
          req.status = params.response.status;
        }
      }
    });
  } catch (error) {
    console.error("Failed to attach debugger:", error);
  }
}

// GIF recording
async function handleGifAction(params: {
  tabId: number;
  action: string;
  filename?: string;
  download?: boolean;
  options?: any;
}): Promise<any> {
  const { tabId, action, filename, download, options } = params;

  switch (action) {
    case "start_recording": {
      gifRecording.set(tabId, { frames: [], recording: true });
      return { started: true };
    }

    case "stop_recording": {
      const state = gifRecording.get(tabId);
      if (state) {
        state.recording = false;
      }
      return { stopped: true, frameCount: state?.frames.length || 0 };
    }

    case "export": {
      const state = gifRecording.get(tabId);
      if (!state || state.frames.length === 0) {
        throw new Error("No frames recorded");
      }

      // For now, just return the last frame as a preview
      // Full GIF encoding would require more complex implementation
      return {
        image: state.frames[state.frames.length - 1],
        frameCount: state.frames.length,
      };
    }

    case "clear": {
      gifRecording.delete(tabId);
      return { cleared: true };
    }

    default:
      throw new Error(`Unknown GIF action: ${action}`);
  }
}

// Capture frame for GIF
async function captureGifFrame(tabId: number) {
  const state = gifRecording.get(tabId);
  if (!state?.recording) return;

  try {
    const dataUrl = await chrome.tabs.captureVisibleTab({ format: "png" });
    const base64 = dataUrl.replace(/^data:image\/png;base64,/, "");
    state.frames.push(base64);
  } catch (error) {
    console.error("Failed to capture GIF frame:", error);
  }
}

// Image upload
async function handleUploadImage(params: {
  tabId: number;
  imageId: string;
  ref?: string;
  coordinate?: [number, number];
  filename?: string;
}): Promise<{ uploaded: boolean }> {
  const { tabId, imageId, ref, coordinate, filename = "image.png" } = params;

  // The imageId should be a base64 image string
  await chrome.scripting.executeScript({
    target: { tabId },
    func: uploadImage,
    args: [imageId, ref, coordinate, filename],
  });

  return { uploaded: true };
}

function uploadImage(
  base64Data: string,
  ref?: string,
  coordinate?: [number, number],
  filename?: string
) {
  // Convert base64 to blob
  const byteCharacters = atob(base64Data);
  const byteNumbers = new Array(byteCharacters.length);
  for (let i = 0; i < byteCharacters.length; i++) {
    byteNumbers[i] = byteCharacters.charCodeAt(i);
  }
  const byteArray = new Uint8Array(byteNumbers);
  const blob = new Blob([byteArray], { type: "image/png" });
  const file = new File([blob], filename || "image.png", { type: "image/png" });

  let target: Element | null = null;

  if (ref) {
    // Find file input by ref
    const find = (el: Element): Element | null => {
      if ((el as any).__cursorRef === ref) return el;
      for (const child of el.children) {
        const result = find(child);
        if (result) return result;
      }
      return null;
    };
    target = find(document.body);
  } else if (coordinate) {
    target = document.elementFromPoint(coordinate[0], coordinate[1]);
  }

  if (target instanceof HTMLInputElement && target.type === "file") {
    // Set files on file input
    const dt = new DataTransfer();
    dt.items.add(file);
    target.files = dt.files;
    target.dispatchEvent(new Event("change", { bubbles: true }));
  } else if (target) {
    // Simulate drag and drop
    const dt = new DataTransfer();
    dt.items.add(file);

    const rect = target.getBoundingClientRect();
    const x = coordinate ? coordinate[0] : rect.left + rect.width / 2;
    const y = coordinate ? coordinate[1] : rect.top + rect.height / 2;

    target.dispatchEvent(
      new DragEvent("dragenter", { bubbles: true, dataTransfer: dt, clientX: x, clientY: y })
    );
    target.dispatchEvent(
      new DragEvent("dragover", { bubbles: true, dataTransfer: dt, clientX: x, clientY: y })
    );
    target.dispatchEvent(
      new DragEvent("drop", { bubbles: true, dataTransfer: dt, clientX: x, clientY: y })
    );
  }
}

// Clean up when tabs are closed
chrome.tabs.onRemoved.addListener((tabId) => {
  mcpTabs.delete(tabId);
  consoleMessages.delete(tabId);
  networkRequests.delete(tabId);
  elementRefs.delete(tabId);
  gifRecording.delete(tabId);

  if (debuggerAttached.has(tabId)) {
    debuggerAttached.delete(tabId);
  }
});

// Initialize on install
chrome.runtime.onInstalled.addListener(() => {
  console.log("Cursor Browser extension installed");
});

// Start connection to MCP server
connectToMcpServer();
