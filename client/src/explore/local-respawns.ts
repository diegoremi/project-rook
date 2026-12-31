// Only the local demo saves absolute times, so closing the last tab does not
// restart a dragon's timer. A hosted room owns its timers on the server.
const key = (source: number) => 'project-rook.respawn.' + source;

export function remainingRespawn(source: number) {
  try {
    const remaining = Number(localStorage.getItem(key(source))) - Date.now();
    return remaining > 0 && Number.isFinite(remaining) ? remaining : 0;
  } catch {
    return 0;
  }
}

export function saveRespawn(source: number, remaining: number) {
  try {
    localStorage.setItem(key(source), String(Date.now() + remaining));
  } catch {
    // The in-memory timer still works when browser storage is disabled.
  }
}
