import * as CFB from "cfb";
import type { WeeklyRecipient } from "./weekly-email";

export const weeklyBannerCid = "weekly-report-header@pdc";
export type OutlookImage = {cid:string; filename:string; mime:string; bytes:Uint8Array};

function utf16le(value: string) {
  const bytes = new Uint8Array(value.length * 2), view = new DataView(bytes.buffer);
  for (let i = 0; i < value.length; i++) view.setUint16(i * 2, value.charCodeAt(i), true);
  return bytes;
}

/** New Outlook template containing an unsent IPM.Note. */
export function outlookTemplate(subject: string, plain: string, html: string, banner?: Uint8Array, charts: OutlookImage[] = [], recipients: {to:WeeklyRecipient[];cc:WeeklyRecipient[]} = {to:[],cc:[]}): ArrayBuffer {
  const file = CFB.utils.cfb_new({ CLSID: "46F0060000000000C000000000000046" });
  function storage(path: string, header: Uint8Array) {
    const properties: number[][] = [];
    function property(tag: number, value: number) {
      const bytes = new Uint8Array(16), view = new DataView(bytes.buffer);
      view.setUint32(0, tag, true);
      view.setUint32(4, 6, true); // readable and writable
      view.setUint32(8, value, true);
      properties.push(Array.from(bytes));
    }
    function stream(tag: number, bytes: Uint8Array, terminator = 0) {
      CFB.utils.cfb_add(file, path + "__substg1.0_" + tag.toString(16).toUpperCase().padStart(8, "0"), bytes);
      property(tag, bytes.length + terminator);
    }
    function unicode(tag: number, value: string) {
      stream(tag, utf16le(value), 2);
    }
    return { property, stream, unicode, finish() {
      CFB.utils.cfb_add(file, path + "__properties_version1.0", new Uint8Array([...header, ...properties.flat()]));
    } };
  }
  const header = new Uint8Array(32);
  const addresses = [...recipients.to, ...recipients.cc];
  const counts = new DataView(header.buffer);
  counts.setUint32(8, addresses.length, true); // next recipient ID
  counts.setUint32(16, addresses.length, true); // recipient count
  addresses.forEach(({name,address}, i) => {
    const row = storage("/__recip_version1.0_#" + i.toString(16).toUpperCase().padStart(8,"0") + "/", new Uint8Array(8));
    row.property(0x30000003, i);
    row.property(0x0c150003, i < recipients.to.length ? 1 : 2); // To / Cc
    row.property(0x0ffe0003, 6); // mail user
    row.property(0x39000003, 0);
    row.unicode(0x3001001f, name || address);
    row.unicode(0x3002001f, "SMTP");
    row.unicode(0x3003001f, address);
    row.unicode(0x39fe001f, address);
    // Unicode one-off SMTP EntryID, independent of a local Outlook address book.
    row.stream(0x0fff0102, Uint8Array.from([0,0,0,0,0x81,0x2b,0x1f,0xa4,0xbe,0xa3,0x10,0x19,0x9d,0x6e,0x00,0xdd,0x01,0x0f,0x54,0x02,0,0,1,0x80,...utf16le((name || address)+"\0SMTP\0"+address+"\0")]));
    row.stream(0x300b0102, new TextEncoder().encode("SMTP:"+address.toUpperCase()+"\0"));
    row.finish();
  });
  const images = [...(banner ? [{cid:weeklyBannerCid,filename:"weekly-report-header.jpg",mime:"image/jpeg",bytes:banner}] : []), ...charts];
  if (images.length) {
    const view = new DataView(header.buffer);
    view.setUint32(12, images.length, true); // next attachment ID
    view.setUint32(20, images.length, true); // attachment count
  }
  images.forEach(({cid,filename,mime,bytes}, index) => {
    const image = storage("/__attach_version1.0_#" + index.toString(16).toUpperCase().padStart(8,"0") + "/", new Uint8Array(8));
    image.property(0x0e210003, index); // attachment number
    image.property(0x37050003, 1); // ATTACH_BY_VALUE
    image.property(0x37140003, 4); // rendered in HTML
    image.property(0x370b0003, 0xffffffff);
    image.property(0x7ffe000b, 1); // hidden from the ordinary attachment list
    image.unicode(0x3707001f, filename);
    image.unicode(0x370e001f, mime);
    image.unicode(0x3712001f, cid);
    image.stream(0x37010102, bytes);
    image.finish();
  });
  const { property, stream, unicode, finish } = storage("/", header);
  unicode(0x001a001f, "IPM.Note");
  unicode(0x0037001f, subject);
  if (recipients.to.length) unicode(0x0e04001f, recipients.to.map(r=>r.name||r.address).join("; "));
  if (recipients.cc.length) unicode(0x0e03001f, recipients.cc.map(r=>r.name||r.address).join("; "));
  unicode(0x1000001f, plain);
  stream(0x10130102, new TextEncoder().encode(html));
  property(0x3fde0003, 65001); // HTML code page
  property(0x0e070003, images.length ? 0x18 : 8); // MSGFLAG_UNSENT | MSGFLAG_HASATTACH
  property(0x340d0003, 0x40000); // STORE_UNICODE_OK
  property(0x10160003, 3); // native body: HTML
  finish();
  for (const id of ["00020102", "00030102", "00040102"]) {
    CFB.utils.cfb_add(file, "__nameid_version1.0/__substg1.0_" + id, new Uint8Array());
  }
  return Uint8Array.from(CFB.write(file, { type: "array" })).buffer;
}
