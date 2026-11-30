"use client";

import { useId, useRef, useState, type ReactNode } from "react";
import { motion, useDragControls, useReducedMotion, type PanInfo } from "framer-motion";
import { DotsSixVertical } from "@phosphor-icons/react";
import { moveCard } from "@/lib/component-card-order";

type Card = { key: string; content: ReactNode };

export default function ComponentCardGroup({ cards, editing, onReorder, onSelect }: {
  cards: Card[];
  editing: boolean;
  onReorder: (keys: string[]) => void;
  onSelect: (key: string) => void;
}) {
  const grid = useRef<HTMLDivElement>(null);
  const hint = useId();
  const [dragging, setDragging] = useState<string | null>(null);
  const [target, setTarget] = useState<string | null>(null);
  const [announcement, setAnnouncement] = useState("");
  const keys = cards.map(card => card.key);
  function reorder(source: string, destination: string) {
    const next = moveCard(keys, source, destination);
    if (!editing || next === keys) return;
    onReorder(next);
    setAnnouncement(`${source}: position ${next.indexOf(source) + 1} of ${next.length}`);
  }
  function hit(source: string, point: PanInfo["point"]) {
    // Only this group's stationary cards can receive a drop; other groups never do.
    const card = Array.from(grid.current?.children ?? []).find(element => {
      const rect = element.getBoundingClientRect();
      return element.getAttribute("data-card-key") !== source && point.x >= rect.left && point.x <= rect.right && point.y >= rect.top && point.y <= rect.bottom;
    });
    return card?.getAttribute("data-card-key") ?? null;
  }
  return <>
    {editing && <p id={hint} className="sr-only">Drag to reorder within this group, or use the arrow keys. Save to keep the order; Cancel to discard it.</p>}
    {editing && <p className="sr-only" aria-live="polite">{announcement}</p>}
    <div ref={grid} className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6" data-component-card-group>
      {cards.map(card => <SortableCard key={card.key} card={card} editing={editing} hint={hint} dragging={dragging === card.key} target={target === card.key}
        onSelect={() => onSelect(card.key)}
        onMove={direction => { const destination = keys[keys.indexOf(card.key) + direction]; if (destination !== undefined) reorder(card.key, destination); }}
        onStart={() => setDragging(card.key)}
        onDrag={point => setTarget(hit(card.key, point))}
        onEnd={point => { const destination = hit(card.key, point); if (destination !== null) reorder(card.key, destination); setDragging(null); setTarget(null); }} />)}
    </div>
  </>;
}

function SortableCard({ card, editing, hint, dragging, target, onSelect, onMove, onStart, onDrag, onEnd }: {
  card: Card; editing: boolean; hint: string; dragging: boolean; target: boolean;
  onSelect: () => void; onMove: (direction: -1 | 1) => void; onStart: () => void;
  onDrag: (point: PanInfo["point"]) => void; onEnd: (point: PanInfo["point"]) => void;
}) {
  const controls = useDragControls();
  const reducedMotion = useReducedMotion();
  return <motion.div layout={!reducedMotion} drag={editing} dragListener={false} dragControls={controls} dragMomentum={false} dragSnapToOrigin
    onDragStart={onStart} onDrag={(_, info) => onDrag(info.point)} onDragEnd={(_, info) => onEnd(info.point)}
    data-card-key={card.key}
    transition={reducedMotion ? { duration: 0 } : { type: "spring", bounce: 0, duration: 0.3 }}
    style={{ zIndex: dragging ? 20 : undefined }}
    className={`relative rounded-[20px] border bg-white text-left shadow-[0_14px_44px_-34px_rgba(11,18,32,0.34)] ${target ? "border-[#0066FF]/40 ring-2 ring-[#0066FF]/10" : "border-black/[0.055]"} ${dragging ? "opacity-90 shadow-xl" : ""}`}>
    {editing ? <>
      <div className="p-4 pr-10">{card.content}</div>
      <button type="button" aria-label={`Reorder ${card.key}`} aria-describedby={hint}
        onPointerDown={event => { if (event.button === 0) controls.start(event); }}
        onKeyDown={event => { if (["ArrowLeft", "ArrowUp", "ArrowRight", "ArrowDown"].includes(event.key)) { event.preventDefault(); onMove(event.key === "ArrowLeft" || event.key === "ArrowUp" ? -1 : 1); } }}
        className="absolute right-2 top-2 grid h-8 w-8 touch-none cursor-grab place-items-center rounded-lg text-[#8A96AA] outline-none hover:bg-[#F3F6FA] focus-visible:ring-2 focus-visible:ring-[#0066FF]/25 active:cursor-grabbing active:bg-[#EEF2F7]">
        <DotsSixVertical size={17} />
      </button>
    </> : <button type="button" onClick={onSelect} className="h-full w-full rounded-[20px] p-4 text-left outline-none hover:bg-[#FDFEFF] focus-visible:ring-2 focus-visible:ring-[#0066FF]/25 active:bg-[#F3F6FA]">{card.content}</button>}
  </motion.div>;
}
