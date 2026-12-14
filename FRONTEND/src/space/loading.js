// Readiness signals for the opening sequence. The intro holds its first
// frame, and later the white screen, until the heavy work has finished.

// A promise plus the function that resolves it. The code that *knows* a
// step is done (inside the 3D scene) resolves it; the code that is
// *waiting* (the intro) awaits it. Neither has to import the other.
function signal() {
  let resolve;
  const promise = new Promise((r) => {
    resolve = r;
  });
  return { promise, resolve };
}

// Settled when the skybox image is loaded, or has failed and the fallback
// stars took over: either way the background is decided.
export const skyboxSettled = signal();
// Every shader in the scene is compiled (see Prewarm).
export const shadersCompiled = signal();

export const sceneReady = Promise.all([skyboxSettled.promise, shadersCompiled.promise]);

const delay = (ms) => new Promise((r) => setTimeout(r, ms));

// Resolves once `promise` has resolved AND at least minMs have passed, but
// never later than maxMs, so a slow device can't freeze the intro forever.
export function waitFor(promise, { minMs, maxMs }) {
  return Promise.race([Promise.all([promise, delay(minMs)]), delay(maxMs)]);
}
