"use client";
import { createContext, useContext, useState } from "react";
import { createReadCache } from "./read-cache";

export function createWorkspaceReads() {
  const entries = new Map<string, ReturnType<typeof createReadCache<unknown>>>();
  return {
    get<T>(url: string): Promise<T> {
      let slot = entries.get(url);
      if (!slot) {
        slot = createReadCache(30_000, async () => {
          const response = await fetch(url, { cache: "no-store" });
          const data = await response.json();
          if (!response.ok) throw Error(data.error || "Unable to load project data.");
          return data;
        });
        if (entries.size >= 40) entries.delete(entries.keys().next().value!);
        entries.set(url, slot);
      }
      return slot.get() as Promise<T>;
    },
    clear() { entries.clear(); },
  };
}
export const WorkspaceReadsContext = createContext<ReturnType<typeof createWorkspaceReads> | null>(null);
export function useWorkspaceReads() {
  const shared = useContext(WorkspaceReadsContext);
  const [local] = useState(createWorkspaceReads);
  return shared ?? local;
}
