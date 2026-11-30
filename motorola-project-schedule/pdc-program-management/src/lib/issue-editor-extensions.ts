import StarterKit from '@tiptap/starter-kit';
import { Color, TextStyle } from '@tiptap/extension-text-style';
import { Extension } from '@tiptap/core';
import { BulletList } from '@tiptap/extension-list';
import type { Node as PMNode, ResolvedPos } from '@tiptap/pm/model';
import { Plugin, TextSelection } from '@tiptap/pm/state';
import { issueLink, MAX_ISSUE_LEVEL, statusBulletDocument } from './issue-rich-text';

export function issueListLevel(pos: ResolvedPos) {
  let level=0;
  for(let i=1;i<=pos.depth;i++) if(pos.node(i).type.name==='listItem') level++;
  return level;
}

// Normal typing is already canonical. Repair only structural edits such as a rich paste or lifting the last bullet.
function validList(list: PMNode, depth: number): boolean {
  if(list.type.name!=='bulletList' || depth>MAX_ISSUE_LEVEL) return false;
  for(let i=0;i<list.childCount;i++) {
    const item=list.child(i), p=item.firstChild;
    if(item.type.name!=='listItem' || p?.type.name!=='paragraph' || item.childCount>2) return false;
    for(let j=0;j<p.childCount;j++) if(!p.child(j).isText || p.child(j).text!.includes('\n')) return false;
    if(item.childCount===2 && !validList(item.child(1),depth+1)) return false;
  }
  return true;
}

// Match positions by text and line breaks, not by the list wrappers that change during normalization.
function textPositions(doc: PMNode) {
  const lines: {pos:number; offset:number; size:number}[]=[];
  let offset=0;
  doc.descendants((n,pos)=>{
    if(!n.isTextblock) return;
    lines.push({pos:pos+1,offset,size:n.content.size}); offset+=n.content.size+1; return false;
  });
  return lines;
}

const StatusOutline=Extension.create({
  name:'statusOutline', priority:1100,
  addKeyboardShortcuts(){return {
    Backspace:()=>this.editor.commands.command(({state,tr,dispatch})=>{
      const selection=state.selection;
      if(!(selection instanceof TextSelection) || !selection.$cursor) return false;
      const pos=selection.$cursor, item=pos.node(-1);
      if(pos.parent.type.name!=='paragraph' || pos.parent.content.size || item.type.name!=='listItem' || item.childCount!==1) return false;
      // Lifting an empty paragraph just makes the outline normalizer wrap it again. Remove the leaf instead.
      const depth=pos.depth-(pos.node(-2).childCount===1 ? 2 : 1);
      if(depth===1 && state.doc.childCount===1) return true; // Keep one editable bullet in an empty block.
      if(dispatch){
        const from=pos.before(depth);
        tr.delete(from,pos.after(depth));
        tr.setSelection(TextSelection.near(tr.doc.resolve(from),-1)).scrollIntoView();
      }
      return true;
    }),
    Tab:()=>issueListLevel(this.editor.state.selection.$from)>=MAX_ISSUE_LEVEL || this.editor.commands.sinkListItem('listItem'),
    'Shift-Tab':()=>issueListLevel(this.editor.state.selection.$from)>1 && this.editor.commands.liftListItem('listItem'),
    'Shift-Enter':()=>this.editor.commands.splitListItem('listItem'),
  };},
  addProseMirrorPlugins(){return [new Plugin({appendTransaction(transactions,_old,state){
    const doc=state.doc;
    if(!transactions.some(t=>t.docChanged) || (doc.childCount===1 && validList(doc.firstChild!,1))) return null;
    const next=state.schema.nodeFromJSON(statusBulletDocument(doc.toJSON()));
    const oldLines=textPositions(doc), newLines=textPositions(next);
    const map=(pos:number)=>{
      const line=oldLines.findLast(l=>l.pos<=pos) ?? oldLines[0];
      const offset=line ? line.offset+Math.max(0,Math.min(pos-line.pos,line.size)) : 0;
      const dest=newLines.findLast(l=>l.offset<=offset)!;
      return dest.pos+Math.min(offset-dest.offset,dest.size);
    };
    const tr=state.tr.replaceWith(0,doc.content.size,next.content);
    tr.setSelection(TextSelection.create(tr.doc,map(state.selection.anchor),map(state.selection.head)));
    if(state.storedMarks) tr.setStoredMarks(state.storedMarks);
    return tr;
  }})];},
});

export const issueEditorExtensions = [
  StarterKit.configure({
    blockquote: false, code: false, codeBlock: false, heading: { levels: [1, 2, 3, 4, 5, 6] }, horizontalRule: false,
    bulletList: false, orderedList: false, trailingNode:false,
    link: { openOnClick: false, autolink: false, linkOnPaste: false, isAllowedUri: href => issueLink(href, false) !== null },
  }),
  BulletList.extend({parseHTML(){return [{tag:'ul'},{tag:'ol'}];}}).configure({keepMarks:true}),
  TextStyle, Color, StatusOutline,
];
