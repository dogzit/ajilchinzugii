import { strFromU8, unzipSync } from 'fflate';

/**
 * File → text, on the server, in memory. PDF through unpdf (pdf.js built for
 * serverless runtimes); DOCX by unzipping the file and reading the paragraph
 * text out of word/document.xml — a DOCX is a ZIP of XML, and nothing more is
 * needed to get its words. No native code, no temp files: the bytes and the
 * text are dropped when the request ends.
 *
 * Images are never sent here: they are read on the phone (ocr.ts).
 */

export const MAX_FILE_BYTES = 15 * 1024 * 1024;
export const MAX_PAGES = 10;
/** About ten dense pages; DOCX has no page count to check. */
export const MAX_TEXT_CHARS = 60_000;

export class ExtractionError extends Error {
  constructor(
    public readonly code:
      | 'too_large'
      | 'too_many_pages'
      | 'unsupported_type'
      | 'unreadable'
      | 'no_text'
      | 'llm_unavailable'
      | 'invalid_output',
  ) {
    super(code);
  }
}

export type DocumentText = { text: string; pages: number };

/**
 * A span's drawn text, completed from its ActualText when that text strictly
 * extends it. Figma's PDF export draws every text frame without its last
 * glyph ("Khurelbaata", "gmail.co") and keeps the full string only in
 * ActualText — which it often mis-encodes ("Winnerˇs", "Engineer€"). So the
 * drawn text stays the source, and only a missing tail is taken.
 */
export function completeFromActualText(drawn: string, actual: string): string {
  const d = drawn.replace(/\s+/g, '');
  const a = actual.replace(/\s+/g, '');
  if (!d || a.length <= d.length || !a.startsWith(d)) return drawn;
  // A matching prefix with a character past Latin-1 proves the encoding; an
  // all-Latin prefix proves nothing, so the tail may then only hold characters
  // every encoding writes the same (Figma's no-break space reads as "€").
  if (!/[^\x00-\xff]/.test(d) && /[^\x21-\x7e\xa1-\xff]/.test(a.slice(d.length))) return drawn;
  let at = 0;
  for (let seen = 0; seen < d.length; at += 1) if (!/\s/.test(actual[at]!)) seen += 1;
  const [, body, end] = drawn.match(/^([\s\S]*?)(\s*)$/)!;
  return body + actual.slice(at).trimEnd() + end;
}

type StructNode = { alt?: string; type?: string; id?: string; children?: StructNode[] };

/** Marked-content id → the ActualText the structure tree gives its element. */
function actualTextById(node: StructNode | null, found = new Map<string, string>()): Map<string, string> {
  for (const child of node?.children ?? []) {
    if (child.type === 'content' && child.id && node!.alt) found.set(child.id, node!.alt);
    else actualTextById(child, found);
  }
  return found;
}

export async function pdfText(bytes: Uint8Array): Promise<DocumentText> {
  const { getDocumentProxy } = await import('unpdf');
  let pdf;
  try {
    pdf = await getDocumentProxy(bytes);
  } catch {
    throw new ExtractionError('unreadable');
  }
  if (pdf.numPages > MAX_PAGES) throw new ExtractionError('too_many_pages');
  const pages: string[] = [];
  for (let n = 1; n <= pdf.numPages; n += 1) {
    const page = await pdf.getPage(n);
    const [tree, content] = await Promise.all([
      page.getStructTree().catch(() => null),
      page.getTextContent({ includeMarkedContent: true }),
    ]);
    const actual = actualTextById(tree as StructNode | null);
    // One buffer per open marked-content span; a closing span is completed, then joins its parent.
    const open = [{ id: null as string | null, text: '' }];
    for (const item of content.items) {
      if ('str' in item) open.at(-1)!.text += item.str + (item.hasEOL ? '\n' : '');
      else if (item.type !== 'endMarkedContent') open.push({ id: item.id ?? null, text: '' });
      else if (open.length > 1) {
        const span = open.pop()!;
        const full = span.id ? actual.get(span.id) : undefined;
        open.at(-1)!.text += full ? completeFromActualText(span.text, full) : span.text;
      }
    }
    pages.push(open.map((span) => span.text).join(''));
  }
  return { text: pages.map((page, i) => `[${i + 1}]\n${page}`).join('\n\n'), pages: pdf.numPages };
}

const ENTITIES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };

export function docxText(bytes: Uint8Array): DocumentText {
  let files;
  try {
    files = unzipSync(bytes, { filter: (file) => file.name === 'word/document.xml' });
  } catch {
    throw new ExtractionError('unreadable');
  }
  const xml = files['word/document.xml'];
  if (!xml) throw new ExtractionError('unreadable');
  const text = strFromU8(xml)
    .replace(/<w:tab\/>/g, '\t')
    .replace(/<w:br[^>]*\/>|<\/w:p>/g, '\n')
    .replace(/<[^>]+>/g, '')
    .replace(/&(#x?[0-9a-f]+|\w+);/gi, (match, entity: string) => {
      if (entity.startsWith('#x')) return String.fromCodePoint(parseInt(entity.slice(2), 16));
      if (entity.startsWith('#')) return String.fromCodePoint(Number(entity.slice(1)));
      return ENTITIES[entity] ?? match;
    })
    .replace(/\n{3,}/g, '\n\n')
    .trim();
  const breaks = (strFromU8(xml).match(/w:type="page"/g) ?? []).length;
  return { text, pages: breaks + 1 };
}

const PDF = 'application/pdf';
const DOCX = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';

export async function fileText(file: File): Promise<DocumentText> {
  if (file.size > MAX_FILE_BYTES) throw new ExtractionError('too_large');
  const bytes = new Uint8Array(await file.arrayBuffer());
  // Trust the bytes, not the name: %PDF- or a ZIP header.
  const isPdf = file.type === PDF || (bytes[0] === 0x25 && bytes[1] === 0x50 && bytes[2] === 0x44 && bytes[3] === 0x46);
  const isZip = bytes[0] === 0x50 && bytes[1] === 0x4b;
  const result = isPdf ? await pdfText(bytes) : isZip && (file.type === DOCX || file.name.endsWith('.docx') || !file.type) ? docxText(bytes) : null;
  if (!result) throw new ExtractionError('unsupported_type');
  if (result.pages > MAX_PAGES) throw new ExtractionError('too_many_pages');
  return result;
}
