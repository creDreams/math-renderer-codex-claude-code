import {findDisplayMath, type DisplayMath} from '../../core/src/display-math.js';
import {findCodeRanges, type TextRange} from '../../core/src/markdown-code.js';
import {assistantTextMatches} from './inline-math.js';

interface Paragraph extends TextRange { text: string }
interface Context {
  paragraphs: Paragraph[];
  blocks: Map<string, DisplayMath>;
}
export interface LocalDisplay {
  source: DisplayMath;
  visible: DisplayMath;
}

const compact = (text: string) => text.normalize('NFC').replace(/\s+/gu, '');
// Keep delimiters, symbols and spaces within each line of the literal formula.
// Indentation outside a line can change with the terminal's continuation margin.
const literal = (text: string) => text.split('\n').map(line => line.trim()).join('\n');

function context(text: string, displays: DisplayMath[], wanted?: ReadonlyMap<string, DisplayMath>): Context {
  const paragraphs: Paragraph[] = [];
  let start = 0;
  const append = (end: number) => {
    while (end > start && text[end - 1] === '\n') end--;
    if (end > start) paragraphs.push({text: text.slice(start, end), start, end});
  };
  for (const separator of text.matchAll(/\n(?:[ \t]*\n)+/g)) {
    append(separator.index);
    start = separator.index + separator[0].length;
  }
  append(text.length);
  const blocks = new Map<string, DisplayMath>();
  const all = compact(text);
  for (const block of displays) {
    const raw = text.slice(block.start, block.end);
    const name = literal(raw);
    if (wanted && !wanted.has(name)) continue;
    const key = compact(raw);
    // Count the entire text, including hidden-fence code and examples, before
    // narrowing to actual display blocks. Never guess a duplicate's identity.
    if (all.indexOf(key) !== all.lastIndexOf(key)) continue;
    blocks.set(name, block);
  }
  return {paragraphs, blocks};
}

function adjacent(ctx: Context, block: DisplayMath) {
  const at = ctx.paragraphs.findIndex(p => p.start === block.start && p.end === block.end);
  if (at < 0) return;
  return {before: ctx.paragraphs[at-1], earlier: ctx.paragraphs[at-2]};
}

function prose(p: Paragraph | undefined): p is Paragraph {
  return !!p && p.text.length <= 2048 && !/^(?: {4}|\t| {0,3}(?:[>\x60~|•│┌└]|[-+*]\s|\d+[.)]\s|\\\[|\$\$|\\begin\{))/m.test(p.text)
    && !/[|│━─]/u.test(p.text) && (p.text.match(/\p{L}/gu)?.length ?? 0) >= 6;
}

/** A narrowly scoped second proof for literal display blocks in long answers.
 * The caller must already have recovered a real assistant boundary. Require a
 * matching opening plus two consecutive, independently checked prose paragraphs
 * introducing a unique equation. Text outside that window cannot authorize images.
 * This never predicts the contents of an unknown Markdown/TeX transformation. */
export function verifyLocalDisplays(message: string, forms: ReadonlySet<string>, text: string, prefix: string,
  gapMatches: (original: string, visible: string) => boolean): LocalDisplay[] {
  const full = prefix + text;
  if (!/\\\[|\$\$|\\begin\{/.test(text)) return [];
  const shown = findDisplayMath(full);
  if (!shown.some(b => b.start >= prefix.length)) return [];
  const screen = context(full, shown);
  const opening = screen.paragraphs[0]?.text;
  if (!opening?.trim()) return [];
  const source = context(message, findDisplayMath(message), screen.blocks);
  const candidates = [...screen.blocks].filter(([raw]) => source.blocks.has(raw));
  if (!candidates.some(([, b]) => b.start >= prefix.length)) return [];
  let previous = -1;
  for (const [raw] of candidates) {
    const start = source.blocks.get(raw)!.start;
    if (start <= previous) return [];
    previous = start;
  }
  const matched = new Map<number, LocalDisplay>();
  for (const form of forms) {
    const ctx = form === message ? source : context(form, findDisplayMath(form), source.blocks);
    if (!ctx.paragraphs[0] || !assistantTextMatches(ctx.paragraphs[0].text, opening)) continue;
    const code = findCodeRanges(form);
    const agrees = (a: Paragraph | undefined, b: Paragraph | undefined) => prose(a) && prose(b) &&
      !code.some(range => a.start < range.end && a.end > range.start) &&
      assistantTextMatches(a.text, b.text);
    let prior: {sourceEnd: number; visibleEnd: number} | undefined;
    for (const [raw, visible] of candidates) {
      const block = ctx.blocks.get(raw);
      if (!block) continue;
      const a = adjacent(ctx, block), b = adjacent(screen, visible);
      let verified = false;
      if (a?.earlier?.start && b?.earlier?.start && agrees(a.before, b.before) && agrees(a.earlier, b.earlier)) {
        const first = b.earlier.text, last = b.before!.text;
        if (compact(first) !== compact(last) && ((first + last).match(/\p{L}/gu)?.length ?? 0) >= 24)
          verified = true;
      }
      // Dense derivations often have only a short label between equations.
      // Check the entire intervening fragment, including tables, even when
      // the first equation has already scrolled into the preceding context.
      if (!verified && prior && block.start >= prior.sourceEnd &&
          gapMatches(form.slice(prior.sourceEnd, block.start), full.slice(prior.visibleEnd, visible.start)))
        verified = true;
      if (!verified) { prior = undefined; continue; }
      prior = {sourceEnd: block.end, visibleEnd: visible.end};
      const offset = prefix.length;
      if (visible.start < offset || matched.has(visible.start)) continue;
      matched.set(visible.start, {source: source.blocks.get(raw)!,
        visible: {...visible, start: visible.start - offset, end: visible.end - offset}});
    }
    if (candidates.every(([, b]) => b.start < prefix.length || matched.has(b.start))) break;
  }
  return [...matched.values()].sort((a,b) => a.visible.start - b.visible.start);
}
