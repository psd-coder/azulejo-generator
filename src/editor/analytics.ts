type EventName =
  "randomize" | "export-image" | "export-texture" | "save-config" | "load-config" | "reset-config";

declare global {
  interface Window {
    umami?: { track: (name: EventName) => Promise<void> };
  }
}

// An ad blocker can block the Umami script, so it may be missing.
export function track(name: EventName): void {
  void window.umami?.track(name);
}
