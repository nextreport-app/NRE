"use client";
import {
  createContext,
  useContext,
  useMemo,
  useEffect,
  type ReactNode,
} from "react";
import {
  readPerformanceSession,
  peekPerformanceSession,
  attemptPerformanceOnce,
  clearPerformanceSession,
  firstPerformanceVisit,
  forgetPerformanceVisit,
  peekPerformanceValue,
  storePerformanceValue,
  deletePerformanceValue,
} from "@/lib/performance-session-cache";
import { clearSocialCache } from "./social/session-cache";
import { invalidatePerformanceJobs } from "@/lib/performance-jobs";
const Scope = createContext("");
export function PerformanceCacheProvider({
  viewerId,
  children,
}: {
  viewerId: string;
  children: ReactNode;
}) {
  useEffect(() => {
    const invalidate = () => {
      clearSocialCache(viewerId);
      clearPerformanceSession(viewerId);
      invalidatePerformanceJobs(viewerId);
    };
    window.addEventListener("nextreport:connections-changed", invalidate);
    return () =>
      window.removeEventListener("nextreport:connections-changed", invalidate);
  }, [viewerId]);
  return <Scope.Provider value={viewerId}>{children}</Scope.Provider>;
}
export function usePerformanceCache() {
  const owner = useContext(Scope);
  return useMemo(
    () => ({
      owner,
      peek: <T,>(key: string) => peekPerformanceValue<T>(owner, key),
      store: (key: string, value: unknown) =>
        storePerformanceValue(owner, key, value),
      remove: (key: string) => deletePerformanceValue(owner, key),
      forget: (key: string) => forgetPerformanceVisit(owner, key),
      first: (key: string) => firstPerformanceVisit(owner, key),
      peekRead:<T,>(url:string)=>peekPerformanceSession<T>(owner,url),
      read: <T,>(url: string, force = false) =>
        readPerformanceSession<T>(owner, url, force),
      once: (key: string, run: () => Promise<unknown>) =>
        attemptPerformanceOnce(owner, key, run),
      clear: () => clearPerformanceSession(owner),
    }),
    [owner],
  );
}
