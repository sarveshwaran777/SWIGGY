// Lightweight Web Audio chime + cross-tab order sync for CampusPass.
let ctx: AudioContext | null = null;
let channel: BroadcastChannel | null = null;

function getCtx(): AudioContext | null {
  if (typeof window === "undefined") return null;
  const AC = (window as any).AudioContext || (window as any).webkitAudioContext;
  if (!AC) return null;
  try {
    if (!ctx) ctx = new AC();
    return ctx;
  } catch {
    return null;
  }
}

function getChannel(): BroadcastChannel | null {
  if (typeof window === "undefined" || typeof BroadcastChannel === "undefined") return null;
  try {
    if (!channel) channel = new BroadcastChannel("cp_orders_sync");
    return channel;
  } catch {
    return null;
  }
}

/** Call from a user gesture (click/tap/key) so the browser allows later alert sounds. */
export function primeOrderSound() {
  const c = getCtx();
  if (c && c.state === "suspended") c.resume().catch(() => {});
}

export function soundEnabled(): boolean {
  if (typeof window === "undefined") return true;
  return localStorage.getItem("cp_vendor_sound") !== "off";
}

export function setSoundEnabled(on: boolean) {
  if (typeof window !== "undefined") localStorage.setItem("cp_vendor_sound", on ? "on" : "off");
  if (on) primeOrderSound();
}

export function playNewOrderSound(force = false) {
  if (!force && !soundEnabled()) return;
  const c = getCtx();
  if (!c) return;
  try {
    if (c.state === "suspended") c.resume().catch(() => {});
    const now = c.currentTime;
    const notes: [number, number][] = [[880, 0], [1174.66, 0.16], [880, 0.34], [1318.51, 0.5]];
    notes.forEach(([freq, offset]) => {
      const osc = c.createOscillator();
      const gain = c.createGain();
      osc.type = "sine";
      osc.frequency.value = freq;
      gain.gain.setValueAtTime(0.0001, now + offset);
      gain.gain.exponentialRampToValueAtTime(0.22, now + offset + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + offset + 0.16);
      osc.connect(gain);
      gain.connect(c.destination);
      osc.start(now + offset);
      osc.stop(now + offset + 0.2);
    });
  } catch {
    // ignore audio failures — toast + badge still alert the vendor
  }
}

export const ORDERS_CHANGED_EVENT = "cp-orders-changed";
export const NOTIFICATIONS_CHANGED_EVENT = "cp-notifications-changed";

export function notifyOrdersChanged() {
  if (typeof window === "undefined") return;
  window.dispatchEvent(new Event(ORDERS_CHANGED_EVENT));
  try {
    getChannel()?.postMessage({ type: "orders_changed", ts: Date.now() });
  } catch {
    // ignore BroadcastChannel failures
  }
}

export function notifyNotificationsChanged() {
  if (typeof window === "undefined") return;
  window.dispatchEvent(new Event(NOTIFICATIONS_CHANGED_EVENT));
}

/** Subscribe to same-tab and cross-tab order updates plus window focus. */
export function subscribeOrdersChanged(cb: () => void): () => void {
  if (typeof window === "undefined") return () => {};
  const onMsg = () => cb();
  window.addEventListener(ORDERS_CHANGED_EVENT, onMsg);
  window.addEventListener("focus", onMsg);
  let bc: BroadcastChannel | null = null;
  try {
    if (typeof BroadcastChannel !== "undefined") {
      bc = new BroadcastChannel("cp_orders_sync");
      bc.onmessage = onMsg;
    }
  } catch {
    bc = null;
  }
  return () => {
    window.removeEventListener(ORDERS_CHANGED_EVENT, onMsg);
    window.removeEventListener("focus", onMsg);
    if (bc) {
      bc.onmessage = null;
      bc.close();
    }
  };
}

export function getSeenAlertIds(userId: string): Set<string> {
  if (typeof window === "undefined") return new Set();
  try {
    const raw = sessionStorage.getItem(`cp_seen_alerts_${userId}`);
    if (!raw) return new Set();
    const arr = JSON.parse(raw);
    return Array.isArray(arr) ? new Set(arr) : new Set();
  } catch {
    return new Set();
  }
}

export function markSeenAlertIds(userId: string, ids: string[]) {
  if (typeof window === "undefined" || ids.length === 0) return;
  try {
    const cur = getSeenAlertIds(userId);
    ids.forEach((id) => cur.add(id));
    // keep bounded to latest 200 ids
    const trimmed = Array.from(cur).slice(-200);
    sessionStorage.setItem(`cp_seen_alerts_${userId}`, JSON.stringify(trimmed));
  } catch {
    // ignore storage failures
  }
}
