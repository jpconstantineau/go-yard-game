// The same overlay works before React starts and while WebGL changes scenes.
const app = document.getElementById("app")!;
const overlay = document.getElementById("loading")!;
const status = overlay.querySelector<HTMLElement>('[role="status"]')!;
const retry = overlay.querySelector("button")!;

// Give WebView a paint between changing the message and doing synchronous
// work such as creating the renderer or compiling the first frame's shaders.
export function afterPaint() {
  return new Promise<void>((resolve) =>
    requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
  );
}

export function isLoading() {
  return !overlay.hidden;
}

export function showLoading(message: string) {
  status.textContent = message;
  app.inert = true;
  overlay.hidden = false;
}

export function finishLoading() {
  overlay.hidden = true;
  overlay.classList.add("compact");
  app.inert = false;
}

export function startupFailed(error: unknown) {
  overlay.classList.add("failed");
  status.textContent = "Could not load the yard. " + String(error);
  retry.hidden = false;
  retry.onclick = () => location.reload();
}
