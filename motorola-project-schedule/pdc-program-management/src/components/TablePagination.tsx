type Props = {
  label: string;
  page: number;
  pages?: number;
  compact?: boolean;
  canPrevious: boolean;
  canNext: boolean;
  onPrevious: () => void;
  onNext: () => void;
};

export default function TablePagination({ label, page, pages, compact=false, canPrevious, canNext, onPrevious, onNext }: Props) {
  const button = "w-20 cursor-pointer rounded-lg px-2 py-1 text-center enabled:hover:bg-slate-50 enabled:hover:text-slate-950 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-200 disabled:cursor-default disabled:text-slate-400";
  return <nav aria-label={label} className={`flex w-full shrink-0 items-center justify-center gap-4 bg-white ${compact?"border-t border-slate-100 py-2 text-xs text-slate-600":"py-4 text-sm text-slate-700"}`}>
    <button type="button" disabled={!canPrevious} onClick={onPrevious} className={button}>Previous</button>
    <span aria-live="polite" aria-atomic="true" className="tabular-nums">{compact?(pages===undefined?page:`${page} / ${pages}`):`Page ${page}${pages===undefined?"":` of ${pages}`}`}</span>
    <button type="button" disabled={!canNext} onClick={onNext} className={button}>Next</button>
  </nav>;
}
