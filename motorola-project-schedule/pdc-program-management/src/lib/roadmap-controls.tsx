"use client";
import type { DesignGroup } from "./project-classifications";

import {
  createContext,
  useContext,
  useState,
  type ReactNode,
} from "react";

export interface FilterOptionSet {
  designGroups?: DesignGroup[];
  designs: string[];
  families: string[];
  hasUncategorized: boolean;
}

interface RoadmapControlsValue {
  editingMode: boolean;
  setEditingMode: (v: boolean) => void;
  filterDesign: string;
  setFilterDesign: (v: string) => void;
  filterFamily: string;
  setFilterFamily: (v: string) => void;
  filterOptions: FilterOptionSet;
  setFilterOptions: (o: FilterOptionSet) => void;
  canEdit: boolean;
  setCanEdit: (v: boolean) => void;
  adding: "price" | "year" | null;
  setAdding: (v: "price" | "year" | null) => void;
}

const ALL = "__all__";

const RoadmapControlsContext = createContext<RoadmapControlsValue | null>(null);

export function RoadmapControlsProvider({
  children,
}: {
  children: ReactNode;
}) {
  const [editingMode, setEditingMode] = useState(false);
  const [filterDesign, setFilterDesign] = useState<string>(ALL);
  const [filterFamily, setFilterFamily] = useState<string>(ALL);
  const [filterOptions, setFilterOptions] = useState<FilterOptionSet>({
    designs: [],
    families: [],
    hasUncategorized: false,
  });
  const [canEdit, setCanEdit] = useState(false);
  const [adding, setAdding] = useState<"price" | "year" | null>(null);

  return (
    <RoadmapControlsContext.Provider
      value={{
        editingMode,
        setEditingMode,
        filterDesign,
        setFilterDesign,
        filterFamily,
        setFilterFamily,
        filterOptions,
        setFilterOptions,
        canEdit,
        setCanEdit,
        adding,
        setAdding,
      }}
    >
      {children}
    </RoadmapControlsContext.Provider>
  );
}

export function useRoadmapControls(): RoadmapControlsValue {
  const ctx = useContext(RoadmapControlsContext);
  if (!ctx) {
    throw new Error("useRoadmapControls must be used within RoadmapControlsProvider");
  }
  return ctx;
}

/** 全局常量:筛选 All 值(与 roadmap 页保持一致) */
export { ALL };

/** 全局常量:未分类筛选值 */
export const UNCATEGORIZED = "__uncategorized__";
