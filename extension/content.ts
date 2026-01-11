// Content script - injected into all pages
// Most functionality is handled via chrome.scripting.executeScript from background
// This script provides persistent element tracking and event listeners

// Store element references that persist across function calls
(window as any).__cursorBrowserRefs = new Map<string, WeakRef<Element>>();

// Listen for messages from background
chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  // Handle any content-script specific messages
  if (message.type === "ping") {
    sendResponse({ pong: true });
  }
});

console.log("Cursor Browser content script loaded");
