import type { ReactNode } from "react";
import type { JSONContent } from "@tiptap/core";
import { ISSUE_RISK_COLORS, issueLink, type IssueRisk } from "@/lib/issue-rich-text";

export function IssueBlockHeading({ title, risk, fontSize="12pt" }: { title: string; risk: IssueRisk | null; fontSize?: "11pt" | "12pt" }) {
  return <strong style={{fontSize,fontWeight:700}}>{title}{risk && <>{": "}<span style={{color:ISSUE_RISK_COLORS[risk]}}>{risk}</span></>}</strong>;
}

export function IssueDocumentView({ doc }: { doc: JSONContent }) {
  function render(node: JSONContent, index: number): ReactNode {
    const children = node.content?.map(render);
    if (node.type === "paragraph") return <p key={index}>{children || <br />}</p>;
    if (node.type === "heading") {
      const level = Math.max(1, Math.min(6, Number(node.attrs?.level) || 3));
      const Heading = `h${level}` as "h1" | "h2" | "h3" | "h4" | "h5" | "h6";
      return <Heading key={index}>{children}</Heading>;
    }
    if (node.type === "bulletList") return <ul key={index}>{children}</ul>;
    if (node.type === "orderedList") return <ol key={index} start={Number(node.attrs?.start) || 1}>{children}</ol>;
    if (node.type === "listItem") return <li key={index}>{children}</li>;
    if (node.type === "hardBreak") return <br key={index} />;
    if (node.type !== "text") return null;
    const marks = node.marks ?? [], attrs = marks.find(mark => mark.type === "textStyle")?.attrs;
    let text: ReactNode = <span style={{ color: attrs?.color, fontSize: attrs?.fontSize }}>{node.text}</span>;
    if (marks.some(mark => mark.type === "bold")) text = <strong>{text}</strong>;
    if (marks.some(mark => mark.type === "italic")) text = <em>{text}</em>;
    if (marks.some(mark => mark.type === "underline")) text = <u>{text}</u>;
    if (marks.some(mark => mark.type === "strike")) text = <s>{text}</s>;
    const href = marks.find(mark => mark.type === "link")?.attrs?.href;
    if (typeof href === "string" && issueLink(href, false)) text = <a href={href} target="_blank" rel="noopener noreferrer">{text}</a>;
    return <span key={index}>{text}</span>;
  }
  return <div className="issue-rich-text">{doc.content?.map(render)}</div>;
}
