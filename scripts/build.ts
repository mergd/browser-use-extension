#!/usr/bin/env bun
// Build script for Cursor Browser extension

import { mkdirSync, cpSync, existsSync } from "fs";
import { join } from "path";

const ROOT = join(import.meta.dir, "..");
const EXTENSION_SRC = join(ROOT, "extension");
const EXTENSION_DIST = join(ROOT, "dist", "extension");

async function build() {
  console.log("Building Cursor Browser extension...");

  // Create dist directory
  mkdirSync(EXTENSION_DIST, { recursive: true });

  // Copy manifest.json
  cpSync(
    join(EXTENSION_SRC, "manifest.json"),
    join(EXTENSION_DIST, "manifest.json")
  );

  // Bundle background script
  console.log("Building background.js...");
  const bgResult = await Bun.build({
    entrypoints: [join(EXTENSION_SRC, "background.ts")],
    outdir: EXTENSION_DIST,
    target: "browser",
    format: "esm",
    minify: false, // Keep readable for debugging
    sourcemap: "external",
  });

  if (!bgResult.success) {
    console.error("Failed to build background.js:", bgResult.logs);
    process.exit(1);
  }

  // Bundle content script
  console.log("Building content.js...");
  const contentResult = await Bun.build({
    entrypoints: [join(EXTENSION_SRC, "content.ts")],
    outdir: EXTENSION_DIST,
    target: "browser",
    format: "iife", // Content scripts need IIFE format
    minify: false,
    sourcemap: "external",
  });

  if (!contentResult.success) {
    console.error("Failed to build content.js:", contentResult.logs);
    process.exit(1);
  }

  // Bundle offscreen script
  console.log("Building offscreen.js...");
  const offscreenResult = await Bun.build({
    entrypoints: [join(EXTENSION_SRC, "offscreen.ts")],
    outdir: EXTENSION_DIST,
    target: "browser",
    format: "iife",
    minify: false,
    sourcemap: "external",
  });

  if (!offscreenResult.success) {
    console.error("Failed to build offscreen.js:", offscreenResult.logs);
    process.exit(1);
  }

  // Copy offscreen.html
  cpSync(
    join(EXTENSION_SRC, "offscreen.html"),
    join(EXTENSION_DIST, "offscreen.html")
  );

  console.log("\nBuild complete!");
  console.log(`Extension built to: ${EXTENSION_DIST}`);
  console.log("\nTo load the extension:");
  console.log("1. Open Chrome and go to chrome://extensions/");
  console.log("2. Enable 'Developer mode' in the top right");
  console.log("3. Click 'Load unpacked' and select the dist/extension folder");
}

build().catch((error) => {
  console.error("Build failed:", error);
  process.exit(1);
});
