"use client";
import { useCallback, useEffect, useEffectEvent, useRef } from "react";
const observedSignals = new Map<string, string>();
/** Cross-tab completion contains only an opaque event ID, never OAuth codes/tokens. */
export function useSocialConnectionRefresh(
  viewerId: string,
  connected: boolean,
  refresh: () => void,
) {
  const pendingUntil = useRef(0),
    lastSignal = useRef(""),
    publishedFor = useRef("");
  const onRefresh = useEffectEvent(refresh);
  const beginConnection = useCallback(() => {
    pendingUntil.current = Date.now() + 10 * 60 * 1000;
  }, []);
  useEffect(() => {
    const key = `nextreport:social-connected:v1:${viewerId}`;
    const receive = (token: unknown) => {
      if (
        typeof token !== "string" ||
        !token ||
        token.length > 128 ||
        token === lastSignal.current
      )
        return;
      lastSignal.current = token;
      observedSignals.set(key, token);
      pendingUntil.current = 0;
      onRefresh();
    };
    try {
      const token = localStorage.getItem(key) ?? "";
      const previous = observedSignals.get(key);
      if (previous !== undefined && token && token !== previous) receive(token);
      else lastSignal.current = token;
      observedSignals.set(key, token);
      while (observedSignals.size > 40)
        observedSignals.delete(observedSignals.keys().next().value!);
    } catch {}
    let channel: BroadcastChannel | null = null;
    try {
      channel = new BroadcastChannel(key);
      channel.onmessage = (event) => receive(event.data);
    } catch {}
    const storage = (event: StorageEvent) => {
      if (event.key === key) receive(event.newValue);
    };
    let lastFocusCheck = Date.now();
    const focus = () => {
      try {
        const token = localStorage.getItem(key);
        if (token && token !== lastSignal.current) {
          receive(token);
          return;
        }
      } catch {}
      // Read-only recovery if cross-tab storage/channel messaging was blocked.
      if (pendingUntil.current > Date.now() || Date.now() - lastFocusCheck >= 30000) {
        lastFocusCheck = Date.now();
        pendingUntil.current = 0;
        onRefresh();
      }
    };
    window.addEventListener("storage", storage);
    window.addEventListener("focus", focus);
    if (connected && publishedFor.current !== key) {
      publishedFor.current = key;
      const token = `${Date.now()}:${Math.random().toString(36).slice(2)}`;
      lastSignal.current = token;
      observedSignals.set(key, token);
      try {
        localStorage.setItem(key, token);
      } catch {}
      try {
        channel?.postMessage(token);
      } catch {}
    }
    return () => {
      window.removeEventListener("storage", storage);
      window.removeEventListener("focus", focus);
      channel?.close();
    };
  }, [viewerId, connected]);
  return beginConnection;
}
