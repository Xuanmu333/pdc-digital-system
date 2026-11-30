"use client";

import { useRef, useState, type CSSProperties } from "react";
import { EditorContent, useEditor, useEditorState } from "@tiptap/react";
import { IssueBlockHeading, IssueDocumentView } from "@/components/IssueDocumentView";
export { IssueDocumentView };
import { DotsSixVertical, LinkSimple, TextIndent, TextOutdent, Trash } from "@phosphor-icons/react";
import { Reorder, useDragControls } from "framer-motion";
import ApplePopover from "@/components/ApplePopover";
import AppleSelect from "@/components/AppleSelect";
import { ISSUE_FIELDS, type ScheduleSheetName } from "@/lib/schedule-dashboard";
import { ISSUE_COLORS, MAX_ISSUE_LEVEL, ISSUE_RISK_COLORS, issueBlockRisk, issueFormatValue, issueLink, issuePlainText, readIssueDocument, statusBulletDocument, withIssueBlockRisk, type IssueRisk } from "@/lib/issue-rich-text";
import { issueEditorExtensions, issueListLevel } from "@/lib/issue-editor-extensions";
import "./IssueEditor.css";

type Props = {
  field: string; sheet: keyof typeof ISSUE_FIELDS; project: string; value: string; formatValue: string; canEdit: boolean;
  title?: string; onTitleChange?: (title: string) => void; onDelete?: () => void;
  reorderId?: string; onMove?: (offset: number) => void;
  onSave: (sheet: ScheduleSheetName, project: string, field: string, value: string) => void;
};

const riskOptions = [{value:"",label:"No risk level"}, ...Object.entries(ISSUE_RISK_COLORS).map(([value,color]) =>
  ({value,label:value,labelStyle:{color,fontWeight:700,fontSize:"12pt"}}))];

function EditableIssue({ field, sheet, project, value, formatValue, title, onTitleChange, onDelete, onMove, onSave, dragControls }: Props & { dragControls: ReturnType<typeof useDragControls> }) {
  // Parent prop updates echo staged keystrokes; do not replace the active editor document.
  const [initialDoc] = useState(() => statusBulletDocument(readIssueDocument(value, formatValue)));
  const risk = issueBlockRisk(formatValue);
  const riskRef = useRef(risk);
  const [colorOpen, setColorOpen] = useState(false), [linkOpen, setLinkOpen] = useState(false);
  const [linkLabel, setLinkLabel] = useState(""), [linkUrl, setLinkUrl] = useState(""), [linkError, setLinkError] = useState("");
  const colorRef = useRef<HTMLButtonElement>(null), linkRef = useRef<HTMLButtonElement>(null);
  const linkRange = useRef({ from: 1, to: 1 });
  const editor = useEditor({
    extensions: issueEditorExtensions, content: initialDoc, immediatelyRender: false,
    editorProps: { attributes: { role: "textbox", "aria-label": field, "aria-multiline": "true", spellcheck: "true" } },
    onUpdate: ({ editor }) => {
      const content = editor.getJSON();
      onSave(sheet, project, field, issuePlainText(content));
      onSave(sheet, project, `${field} Format`, issueFormatValue(content, riskRef.current));
    },
  });
  const state = useEditorState({ editor, selector: ({ editor }) => ({
    color: editor?.getAttributes("textStyle").color || "#33415C",
    bold: editor?.isActive("bold") ?? false, empty: editor?.isEmpty ?? true,
    indent: !!editor && issueListLevel(editor.state.selection.$from)<MAX_ISSUE_LEVEL && editor.can().sinkListItem("listItem"),
    outdent: !!editor && issueListLevel(editor.state.selection.$from)>1 && editor.can().liftListItem("listItem"),
  }) });

  function openLink() {
    if (!editor) return;
    if (editor.isActive("link")) editor.commands.extendMarkRange("link");
    linkRange.current = { from: editor.state.selection.from, to: editor.state.selection.to };
    setLinkLabel(editor.state.doc.textBetween(linkRange.current.from, linkRange.current.to, " "));
    setLinkUrl(editor.getAttributes("link").href || ""); setLinkError(""); setColorOpen(false); setLinkOpen(true);
  }
  function insertLink() {
    const href = issueLink(linkUrl);
    if (!editor || !href) { setLinkError("Enter a valid web or email address."); return; }
    const range = linkRange.current, label = linkLabel.trim() || href;
    const chain = editor.chain().focus().setTextSelection(range);
    if (range.from !== range.to && label === editor.state.doc.textBetween(range.from, range.to, " ")) chain.setLink({ href }).run();
    else {
      const marks = (editor.state.storedMarks ?? editor.state.doc.resolve(range.from).marks()).filter(mark => mark.type.name !== "link").map(mark => mark.toJSON());
      chain.insertContent({ type: "text", text: label, marks: [...marks, { type: "link", attrs: { href } }] }).run();
    }
    setLinkOpen(false);
  }
  return <div className="issue-editor-card">
    <div className="issue-editor-heading">
      {onMove && <button type="button" className="issue-reorder-handle apple-tooltip-trigger" aria-label={`Reorder ${title ?? field}; drag or use arrow keys`} data-tooltip="Drag to reorder · ↑ ↓" style={{ touchAction: "none" }} onPointerDown={event => dragControls.start(event)} onKeyDown={event => { if (event.key === "ArrowUp" || event.key === "ArrowDown") { event.preventDefault(); onMove(event.key === "ArrowUp" ? -1 : 1); } }}><DotsSixVertical size={17} /></button>}
      <div className="issue-block-heading-fields">
        <input className="issue-block-title" aria-label="Text block title" placeholder="Text block title" maxLength={120} size={Math.min(35,((title ?? field) || "Text block title").length)} value={title ?? field} onChange={event => onTitleChange?.(event.target.value)} readOnly={!onTitleChange} />
        <AppleSelect ariaLabel={`Risk level: ${title || "Text block"}`} className="issue-risk-control" value={risk ?? ""} options={riskOptions} onChange={value=>{
          const next = value ? value as IssueRisk : null;
          riskRef.current = next;
          onSave(sheet,project,`${field} Format`,withIssueBlockRisk(formatValue,next));
        }}/>
      </div>
      <div className="issue-editor-toolbar" role="toolbar" aria-label={`${field} text formatting`} onMouseDown={event => { if (!(event.target as HTMLElement).closest("input")) event.preventDefault(); }}>
        <button ref={colorRef} type="button" className="issue-toolbar-button issue-color-trigger apple-tooltip-trigger" aria-label="Text color" data-tooltip="Text color" aria-haspopup="menu" aria-expanded={colorOpen} disabled={!editor} onClick={() => { setLinkOpen(false); setColorOpen(open => !open); }}>A<span style={{ backgroundColor: state?.color }} /></button>
        <ApplePopover open={colorOpen} anchorRef={colorRef} onClose={() => setColorOpen(false)} role="menu" ariaLabel="Text color" width={238} estimatedHeight={170} className="issue-color-options">
          {ISSUE_COLORS.map(color => <button type="button" role="menuitem" key={color} aria-label={`Use text color ${color}`} aria-current={String(state?.color).toUpperCase() === color ? true : undefined} style={{ backgroundColor: color }} onClick={() => { editor?.chain().focus().setColor(color).run(); setColorOpen(false); }} />)}
        </ApplePopover>
        <button type="button" className="issue-toolbar-button apple-tooltip-trigger" aria-label="Bold" data-tooltip="Bold" aria-pressed={state?.bold ?? false} disabled={!editor} onClick={() => editor?.chain().focus().toggleBold().run()}><strong>B</strong></button>
        <span className="issue-toolbar-divider" aria-hidden="true" />
        <button type="button" className="issue-toolbar-button apple-tooltip-trigger" aria-label="Decrease indent" data-tooltip="Decrease indent · Shift+Tab" disabled={!state?.outdent} onClick={() => editor?.chain().focus().liftListItem("listItem").run()}><TextOutdent size={16} /></button>
        <button type="button" className="issue-toolbar-button apple-tooltip-trigger" aria-label="Increase indent" data-tooltip="Increase indent · Tab" disabled={!state?.indent} onClick={() => editor?.chain().focus().sinkListItem("listItem").run()}><TextIndent size={16} /></button>
        <button ref={linkRef} type="button" className="issue-toolbar-button apple-tooltip-trigger" aria-label="Insert link" data-tooltip="Insert link" aria-haspopup="dialog" aria-expanded={linkOpen} disabled={!editor} onClick={openLink}><LinkSimple size={15} /></button>
        {onDelete && <button type="button" className="issue-toolbar-button apple-tooltip-trigger" aria-label={`Delete ${title ?? field} text block`} data-tooltip="Delete text block" onClick={onDelete}><Trash size={15} /></button>}
        <ApplePopover open={linkOpen} anchorRef={linkRef} onClose={() => setLinkOpen(false)} ariaLabel="Insert link" width={290} estimatedHeight={250} className="issue-link-dialog">
          <form onSubmit={event => { event.preventDefault(); insertLink(); }}>
            <label>Link text<input value={linkLabel} onChange={event => setLinkLabel(event.target.value)} placeholder="Displayed text" /></label>
            <label>URL<input type="text" inputMode="url" autoFocus value={linkUrl} onChange={event => { setLinkUrl(event.target.value); setLinkError(""); }} placeholder="https://example.com" /></label>
            {linkError && <p role="alert">{linkError}</p>}
            <div><button type="button" onClick={() => { setLinkOpen(false); editor?.commands.focus(); }}>Cancel</button><button type="submit">Insert link</button></div>
          </form>
        </ApplePopover>
      </div>
    </div>
    <div className="issue-editor-body" data-empty={state?.empty ?? true} data-placeholder="Add the latest signal, owner, decision, and next action…" style={{ "--issue-min-height": sheet === "Camera Issues" ? "144px" : "192px" } as CSSProperties}>
      <EditorContent editor={editor} className="issue-rich-text" />
    </div>
  </div>;
}

export default function IssueEditor(props: Props) {
  const dragControls = useDragControls();
  if (props.canEdit) {
    const editor = <EditableIssue {...props} dragControls={dragControls} />;
    return props.reorderId ? <Reorder.Item as="div" value={props.reorderId} dragListener={false} dragControls={dragControls} whileDrag={{ scale: 1.01, boxShadow: "0 18px 42px -24px rgba(11,18,32,0.3)" }} transition={{ type: "spring", bounce: 0, duration: 0.3 }}>{editor}</Reorder.Item> : editor;
  }
  return <article className="issue-readonly"><h3><IssueBlockHeading title={props.title ?? props.field} risk={issueBlockRisk(props.formatValue)}/></h3>{props.value ? <IssueDocumentView doc={statusBulletDocument(readIssueDocument(props.value, props.formatValue))} /> : <p className="issue-no-update">No update</p>}</article>;
}
