import type { ReactNode } from "react";

export const gapColors = {
  red: { color: "#a22c35", backgroundColor: "#fbeaec" },
  yellow: { color: "#795500", backgroundColor: "#fff3cd" },
  green: { color: "#186542", backgroundColor: "#e7f4ed" },
};

export default function GapBadge({tone,children}:{tone:keyof typeof gapColors|null;children:ReactNode}) {
  if (!tone) return <span style={{color:"#596980"}}>{children}</span>;
  return <span style={{display:"inline-block",padding:"1px 4px",borderRadius:5,fontWeight:650,...gapColors[tone]}}>{children}</span>;
}
