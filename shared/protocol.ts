// Message types between native host and extension

export type MessageType =
  | "tabs_context"
  | "tabs_create"
  | "navigate"
  | "read_page"
  | "find"
  | "form_input"
  | "computer"
  | "javascript"
  | "get_page_text"
  | "resize_window"
  | "read_console"
  | "read_network"
  | "gif_action"
  | "upload_image";

export interface BaseMessage {
  id: string;
  type: MessageType;
}

export interface RequestMessage extends BaseMessage {
  params: Record<string, unknown>;
}

export interface ResponseMessage extends BaseMessage {
  success: boolean;
  result?: unknown;
  error?: string;
}

// Tab management
export interface TabInfo {
  id: number;
  url: string;
  title: string;
  groupId?: number;
}

export interface TabsContextResult {
  tabs: TabInfo[];
  groupId?: number;
}

// Read page
export interface AXNode {
  role: string;
  name: string;
  ref: string;
  value?: string;
  checked?: boolean;
  selected?: boolean;
  disabled?: boolean;
  children?: AXNode[];
}

export interface ReadPageParams {
  tabId: number;
  depth?: number;
  filter?: "interactive" | "all";
  ref_id?: string;
}

// Computer actions
export type ComputerAction =
  | "left_click"
  | "right_click"
  | "double_click"
  | "triple_click"
  | "type"
  | "screenshot"
  | "wait"
  | "scroll"
  | "key"
  | "left_click_drag"
  | "zoom"
  | "scroll_to"
  | "hover";

export interface ComputerParams {
  tabId: number;
  action: ComputerAction;
  coordinate?: [number, number];
  text?: string;
  duration?: number;
  scroll_direction?: "up" | "down" | "left" | "right";
  scroll_amount?: number;
  ref?: string;
  modifiers?: string;
  region?: [number, number, number, number];
  start_coordinate?: [number, number];
  repeat?: number;
}

// Navigate
export interface NavigateParams {
  tabId: number;
  url: string;
}

// Find
export interface FindParams {
  tabId: number;
  query: string;
}

export interface FindResult {
  ref: string;
  role: string;
  name: string;
  description?: string;
}

// Form input
export interface FormInputParams {
  tabId: number;
  ref: string;
  value: string | boolean | number;
}

// JavaScript execution
export interface JavaScriptParams {
  tabId: number;
  text: string;
}

// Console messages
export interface ConsoleMessage {
  level: string;
  text: string;
  timestamp: number;
  url?: string;
  line?: number;
}

export interface ReadConsoleParams {
  tabId: number;
  pattern?: string;
  onlyErrors?: boolean;
  limit?: number;
  clear?: boolean;
}

// Network requests
export interface NetworkRequest {
  url: string;
  method: string;
  status?: number;
  type: string;
  timestamp: number;
}

export interface ReadNetworkParams {
  tabId: number;
  urlPattern?: string;
  limit?: number;
  clear?: boolean;
}

// GIF
export type GifAction = "start_recording" | "stop_recording" | "export" | "clear";

export interface GifParams {
  tabId: number;
  action: GifAction;
  filename?: string;
  download?: boolean;
  options?: {
    showClickIndicators?: boolean;
    showDragPaths?: boolean;
    showActionLabels?: boolean;
    showProgressBar?: boolean;
    showWatermark?: boolean;
    quality?: number;
  };
}

// Image upload
export interface UploadImageParams {
  tabId: number;
  imageId: string;
  ref?: string;
  coordinate?: [number, number];
  filename?: string;
}
