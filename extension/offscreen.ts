// Offscreen document for screenshot capture and image processing
// Used in Manifest V3 where service workers can't access DOM/Canvas APIs

const canvas = document.getElementById("canvas") as HTMLCanvasElement;
const ctx = canvas.getContext("2d")!;

// Listen for messages from the service worker
chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (message.type === "crop_image") {
    cropImage(message.imageData, message.region)
      .then((result) => sendResponse({ success: true, data: result }))
      .catch((error) => sendResponse({ success: false, error: error.message }));
    return true; // Async response
  }

  if (message.type === "encode_gif") {
    encodeGif(message.frames, message.options)
      .then((result) => sendResponse({ success: true, data: result }))
      .catch((error) => sendResponse({ success: false, error: error.message }));
    return true;
  }
});

async function cropImage(
  base64Data: string,
  region: [number, number, number, number]
): Promise<string> {
  const [x0, y0, x1, y1] = region;
  const width = x1 - x0;
  const height = y1 - y0;

  // Load image
  const img = new Image();
  await new Promise<void>((resolve, reject) => {
    img.onload = () => resolve();
    img.onerror = reject;
    img.src = `data:image/png;base64,${base64Data}`;
  });

  // Set canvas size and draw cropped region
  canvas.width = width;
  canvas.height = height;
  ctx.drawImage(img, x0, y0, width, height, 0, 0, width, height);

  // Return cropped image as base64
  const dataUrl = canvas.toDataURL("image/png");
  return dataUrl.replace(/^data:image\/png;base64,/, "");
}

async function encodeGif(
  frames: string[],
  options: {
    delay?: number;
    quality?: number;
  }
): Promise<string> {
  // Simple GIF encoding using canvas
  // For a full implementation, we'd use a library like gif.js

  if (frames.length === 0) {
    throw new Error("No frames to encode");
  }

  // For now, just return the last frame as a static image
  // A proper implementation would use a GIF encoder library
  return frames[frames.length - 1];
}

console.log("Cursor Browser offscreen document loaded");
