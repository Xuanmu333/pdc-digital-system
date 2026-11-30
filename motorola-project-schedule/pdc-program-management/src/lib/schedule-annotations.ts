import { copyPlan, day, sameId, readPlan, decorationStyle, annotationSize, type Plan, type ScheduleAnnotation, type ScheduleShape } from "./schedule-generator-model";

export const SCHEDULE_INSERT_MIME = "application/x-pdc-schedule-insert";
export type ScheduleInsertTool = "milestone" | "text" | "rectangle";
export type AnnotationPosition = Pick<ScheduleAnnotation, "timelineId" | "date" | "offsetY">;

export function saveAnnotation(plan: Plan, annotation: ScheduleAnnotation): Plan {
  if (!plan.timelines.some(lane => sameId(lane.id, annotation.timelineId))) throw new Error("Choose a timeline for this annotation.");
  if (!annotation.text.trim() || annotation.text.length > 1000) throw new Error("Enter 1–1000 characters.");
  day(annotation.date);
  if (!Number.isFinite(annotation.offsetY)) throw new Error("Invalid annotation position.");
  const next = copyPlan(plan), item = { ...annotation, ...annotationSize(annotation), text: annotation.text.trim(), offsetY: Math.max(8, Math.min(160, annotation.offsetY)) };
  if (item.style) item.style = decorationStyle(item.style);
  const annotations = next.generator.annotations ??= [];
  const index = annotations.findIndex(existing => existing.id === item.id);
  if (index < 0) annotations.push(item); else annotations[index] = item;
  return next;
}

export function removeAnnotation(plan: Plan, id: string): Plan {
  const next = copyPlan(plan);
  next.generator.annotations = (next.generator.annotations ?? []).filter(item => item.id !== id);
  return next;
}

/** Deterministic SVG wrapping also works in vector and image exports. */
export function annotationLines(text: string, columns = 34): string[] {
  return text.split(/\r?\n/).flatMap(paragraph => {
    const lines: string[] = []; let line = "", width = 0;
    for (const character of paragraph) {
      const size = /[^\u0000-\u00ff]/u.test(character) ? 2 : 1;
      if (width + size > columns) { lines.push(line); line = ""; width = 0; }
      line += character; width += size;
    }
    return [...lines, line];
  });
}
export function annotationLayout(annotation: ScheduleAnnotation) {
  const fontSize = annotation.style?.fontSize ?? 12, lineHeight = Math.round(fontSize * 1.42);
  const width = annotation.width ?? 240;
  const lines = annotationLines(annotation.text, Math.max(4, Math.floor((width - 24) / (fontSize * .55))));
  return { fontSize, lineHeight, lines, width, height: Math.max(annotation.height ?? 0, lines.length * lineHeight + 24) };
}
export function saveShape(plan: Plan, shape: ScheduleShape): Plan {
  const next = copyPlan(plan), shapes = next.generator.shapes ??= [];
  const index = shapes.findIndex(item => item.id === shape.id);
  if (index < 0) shapes.push(structuredClone(shape)); else shapes[index] = structuredClone(shape);
  return readPlan(next);
}
export function removeShape(plan: Plan, id: string): Plan {
  const next = copyPlan(plan); next.generator.shapes = (next.generator.shapes ?? []).filter(item => item.id !== id); return next;
}
export const borderDash = (style?: { borderLineType?: string }) => style?.borderLineType === "dashed" ? "8 5" : style?.borderLineType === "dotted" ? "2 4" : undefined;
