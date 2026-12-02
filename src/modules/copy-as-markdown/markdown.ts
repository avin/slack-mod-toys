/*
 * DOM -> Markdown for Slack messages.
 *
 * Slack marks up rich text with `data-stringify-*` attributes for its own copy
 * handler. This serializer reads the same attributes and falls back to plain
 * HTML tags (b, i, code, pre, blockquote, ul, ...) for other markup.
 */

export type EmojiMode = 'unicode' | 'shortcode';

export interface MarkdownOptions {
  emoji: EmojiMode;
}

interface Context {
  options: MarkdownOptions;
  /** Inside code: no Markdown syntax, just text. */
  plain: boolean;
}

/*
 * While serializing, line structure is kept as sentinels, resolved by `finalize`:
 * neighbouring breaks merge into the strongest one, breaks at the edges disappear.
 */
/** Start or end of a block: one line break. */
const LINE = '\uE000';
/** Around quotes, lists and code blocks: a blank line, or the next line would join them. */
const PARAGRAPH = '\uE001';
/** Newline inside a code block: kept as is, never merged. Resolved by `toMarkdown`. */
const CODE_NEWLINE = '\uE002';

const BREAKS_RE = /[\n\uE000\uE001]+/g;
const ANY_BREAK_RE = /[\n\uE000\uE001\uE002]+/g;

/** Not part of the message text. */
const SKIP_SELECTOR = [
  '[data-stringify-ignore]',
  '[hidden]',
  'svg',
  'style',
  'script',
  'template',
  // Sender and time go into the header (see conversation.ts), "(edited)" nowhere.
  '[data-qa="message_sender"]',
  '.c-timestamp',
  '.c-message__edited_label',
  // Link previews (unfurls): a card that is one big link; the URL itself is in the text.
  'a.c-message_attachment_v3',
  // "Show more" / "Show less" of long messages.
  '[data-qa$="truncation_expand_button"]',
  '[data-qa$="truncation_collapse_button"]',
].join(', ');

const TAG_KINDS: Record<string, string> = {
  B: 'bold',
  STRONG: 'bold',
  I: 'italic',
  EM: 'italic',
  S: 'strike',
  DEL: 'strike',
  STRIKE: 'strike',
  U: 'underline',
  CODE: 'code',
  PRE: 'pre',
  BLOCKQUOTE: 'quote',
  UL: 'unordered-list',
  OL: 'ordered-list',
  BR: 'br',
  A: 'link',
  IMG: 'image',
  HR: 'divider',
  H1: 'header',
  H2: 'header',
  H3: 'header',
  H4: 'header',
  H5: 'header',
  H6: 'header',
};

const BLOCK_TAGS = new Set([
  'DIV',
  'P',
  'LI',
  'SECTION',
  'ARTICLE',
  'HEADER',
  'FOOTER',
  'TABLE',
  'TR',
  'FIGURE',
]);

const LIST_KINDS = new Set(['unordered-list', 'ordered-list', 'check-list']);

/** Standard emoji images are named by their code points: `.../google-medium/261d-1f3fb.png`. */
const STANDARD_EMOJI_RE =
  /\/production-standard-emoji-assets\/.*\/([0-9a-f]+(?:-[0-9a-f]+)*)\.png/i;
const VARIATION_SELECTOR_16 = '️';

const kindOf = (el: Element): string => {
  const type = el.getAttribute('data-stringify-type');
  if (type) {
    return type;
  }
  if (el.hasAttribute('data-stringify-emoji')) {
    return 'emoji';
  }
  const tagKind = TAG_KINDS[el.tagName];
  if (tagKind) {
    return tagKind;
  }
  return BLOCK_TAGS.has(el.tagName) ? 'block' : 'inline';
};

const isList = (node: Node): node is Element =>
  node instanceof Element && LIST_KINDS.has(kindOf(node));

const isBlankText = (node: Node): boolean =>
  node.nodeType === Node.TEXT_NODE && !node.nodeValue?.trim();

/** Resolves break sentinels into newlines and tidies up lines; code newlines stay sentinels. */
const finalize = (raw: string): string =>
  raw
    .replace(BREAKS_RE, (run) => {
      let count = (run.match(/\n/g) ?? []).length;
      if (run.includes(LINE)) {
        count = Math.max(count, 1);
      }
      if (run.includes(PARAGRAPH)) {
        count = Math.max(count, 2);
      }
      return '\n'.repeat(Math.min(count, 2));
    })
    .split('\n')
    .map((line) => line.trimEnd())
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .replace(/^\n+|\n+$/g, '');

/** Prefixes the first line with `first` and every other line (code lines too) with `rest`. */
const prefixLines = (text: string, first: string, rest: string): string =>
  first + text.replace(/(\n|\uE002)/g, `$1${rest}`);

/** Wraps every line of `inner` in `mark`, keeping edge whitespace outside: `**a** `, not `**a **`. */
const wrapLines = (inner: string, mark: string): string =>
  inner
    .split(/([\n\uE000\uE001\uE002]+)/)
    .map((part, index) => {
      if (index % 2 === 1) {
        return part;
      }
      const match = /^(\s*)([\s\S]*?)(\s*)$/.exec(part);
      if (!match?.[2]) {
        return part;
      }
      return `${match[1]}${mark}${match[2]}${mark}${match[3]}`;
    })
    .join('');

const longestRun = (text: string, char: string): number =>
  Math.max(0, ...[...text.matchAll(new RegExp(`\\${char}+`, 'g'))].map((m) => m[0].length));

const inlineCode = (raw: string): string => {
  const text = raw.replace(ANY_BREAK_RE, ' ');
  if (!text.trim()) {
    return text;
  }
  const fence = '`'.repeat(longestRun(text, '`') + 1);
  const pad = text.startsWith('`') || text.endsWith('`') ? ' ' : '';
  return `${fence}${pad}${text}${pad}${fence}`;
};

const emojiText = (el: Element, ctx: Context): string => {
  const code = el.getAttribute('data-stringify-emoji') ?? el.getAttribute('alt') ?? '';
  if (ctx.options.emoji !== 'unicode') {
    return code;
  }
  const src = el.getAttribute('src') ?? el.querySelector('img')?.getAttribute('src') ?? '';
  const hex = STANDARD_EMOJI_RE.exec(src)?.[1];
  if (!hex) {
    return code;
  }
  try {
    const points = hex.split('-').map((h) => Number.parseInt(h, 16));
    const emoji = String.fromCodePoint(...points);
    // Slack drops U+FE0F from file names; without it ☝ or ❤ may render as plain text.
    const [first] = points;
    return points.length === 1 && first !== undefined && first < 0x1f000
      ? emoji + VARIATION_SELECTOR_16
      : emoji;
  } catch {
    return code;
  }
};

const unwrapRedirect = (href: string): string => {
  try {
    const url = new URL(href);
    if (url.hostname.endsWith('slack-redir.net')) {
      return url.searchParams.get('url') ?? href;
    }
  } catch {
    // Not an absolute URL: leave it as is.
  }
  return href;
};

const safeDecode = (text: string): string => {
  try {
    return decodeURI(text);
  } catch {
    return text;
  }
};

const stripScheme = (text: string): string => text.trim().replace(/^[a-z][a-z\d+.-]*:(\/\/)?/i, '');

const normalizeUrl = (text: string): string =>
  stripScheme(safeDecode(text))
    .replace(/^www\./i, '')
    .replace(/\/+$/, '')
    .toLowerCase();

/** The label is the URL itself, possibly shortened by Slack (`github.com/…/file.ts`). */
const isUrlLabel = (label: string, url: string): boolean => {
  const l = label.trim().replace(/\/+$/, '');
  const u = url.trim().replace(/\/+$/, '');
  if (l === u || safeDecode(l) === safeDecode(u)) {
    return true;
  }
  const parts = normalizeUrl(label).split(/…|\.\.\./);
  if (parts.length !== 2) {
    return false;
  }
  const [head = '', tail = ''] = parts;
  const full = normalizeUrl(url);
  return full.startsWith(head) && full.endsWith(tail);
};

const escapeLinkLabel = (label: string): string => label.replace(/([[\]])/g, '\\$1');

const escapeLinkUrl = (url: string): string =>
  url.replace(/ /g, '%20').replace(/\(/g, '%28').replace(/\)/g, '%29');

const link = (a: Element, ctx: Context): string => {
  const label = finalize(serializeNodes([...a.childNodes], ctx)).trim();
  const href = a.getAttribute('data-stringify-link') ?? a.getAttribute('href') ?? '';
  if (!href || href.startsWith('#') || href.startsWith('javascript:')) {
    return label;
  }
  const url = unwrapRedirect(href);

  // Slack shortens long URLs on screen; the full one is in the attributes.
  if (a.getAttribute('data-truncated-link') === 'true' || !label || isUrlLabel(label, url)) {
    return url.startsWith('mailto:') ? url.slice('mailto:'.length) : url;
  }
  // An autolinked domain the author typed without a scheme ("traces.com"): keep their text.
  if (normalizeUrl(label) === normalizeUrl(url) || ctx.plain) {
    return label;
  }
  return `[${escapeLinkLabel(label)}](${escapeLinkUrl(url)})`;
};

const codeBlock = (pre: Element, ctx: Context): string => {
  const raw = serializeNodes([...pre.childNodes], { ...ctx, plain: true });
  const code = raw
    .replace(/\uE001/g, '\n\n')
    .replace(/\uE000/g, '\n')
    .replace(/^\n+|\n+$/g, '');
  const fence = '`'.repeat(Math.max(3, longestRun(code, '`') + 1));
  const language =
    pre.getAttribute('data-stringify-language') ??
    pre.querySelector('[data-stringify-language]')?.getAttribute('data-stringify-language') ??
    '';
  const body = code.replace(/\n/g, CODE_NEWLINE);
  return `${PARAGRAPH}${fence}${language}${CODE_NEWLINE}${body}${CODE_NEWLINE}${fence}${PARAGRAPH}`;
};

const quote = (el: Element, ctx: Context): string => {
  const inner = finalize(serializeNodes([...el.childNodes], ctx));
  if (ctx.plain) {
    return `${LINE}${inner}${LINE}`;
  }
  return `${PARAGRAPH}${prefixLines(inner, '> ', '> ')}${PARAGRAPH}`;
};

const listMarker = (kind: string, number: number, item: Element): string => {
  if (kind === 'ordered-list') {
    return `${number}. `;
  }
  if (kind === 'check-list') {
    const checked = item.getAttribute('aria-checked') === 'true' || /checked/.test(item.className);
    return checked ? '- [x] ' : '- [ ] ';
  }
  return '- ';
};

/**
 * Slack renders nested lists as flat sibling lists with `data-indent`, so a run of
 * neighbouring lists is serialized together, without blank lines between them.
 */
const lists = (group: Element[], ctx: Context): string => {
  const lines: string[] = [];
  for (const list of group) {
    const kind = kindOf(list);
    const indent = Number(list.getAttribute('data-indent')) || 0;
    const quoted = list.getAttribute('data-border') === '1';
    let number = Number(list.getAttribute('start')) || 1;
    for (const item of list.children) {
      if (item.tagName !== 'LI') {
        continue;
      }
      const marker = listMarker(kind, number, item);
      number += 1;
      const pad = ' '.repeat(indent * 4);
      const body = finalize(serializeNodes([...item.childNodes], ctx));
      let line = prefixLines(body, pad + marker, pad + ' '.repeat(marker.length));
      if (quoted) {
        line = prefixLines(line, '> ', '> ');
      }
      lines.push(line);
    }
  }
  return `${PARAGRAPH}${lines.join('\n')}${PARAGRAPH}`;
};

const serializeElement = (el: Element, ctx: Context): string => {
  if (el.matches(SKIP_SELECTOR)) {
    return '';
  }
  const children = () => serializeNodes([...el.childNodes], ctx);

  switch (kindOf(el)) {
    case 'replace':
      // Slack's own text for the element, e.g. the full URL of a shortened link.
      return el.getAttribute('data-stringify-text') ?? children();
    case 'paragraph-break':
      return '\n\n';
    case 'br':
      return '\n';
    case 'bold':
      return ctx.plain ? children() : wrapLines(children(), '**');
    case 'italic':
      return ctx.plain ? children() : wrapLines(children(), '*');
    case 'strike':
      return ctx.plain ? children() : wrapLines(children(), '~~');
    case 'code':
      return ctx.plain
        ? children()
        : inlineCode(serializeNodes([...el.childNodes], { ...ctx, plain: true }));
    case 'pre':
      return ctx.plain ? children() : codeBlock(el, ctx);
    case 'quote':
      return quote(el, ctx);
    case 'unordered-list':
    case 'ordered-list':
    case 'check-list':
      return lists([el], ctx);
    case 'mention':
    case 'channel':
      return el.getAttribute('data-stringify-label') ?? el.textContent ?? '';
    case 'emoji':
      return emojiText(el, ctx);
    case 'link':
      return link(el, ctx);
    case 'image':
      return '';
    case 'header':
      return ctx.plain ? `${LINE}${children()}${LINE}` : `${PARAGRAPH}## ${children()}${PARAGRAPH}`;
    case 'divider':
      return ctx.plain ? LINE : `${PARAGRAPH}---${PARAGRAPH}`;
    case 'block':
      return `${LINE}${children()}${LINE}`;
    default:
      return children();
  }
};

function serializeNodes(nodes: Node[], ctx: Context): string {
  let out = '';
  let listGroup: Element[] = [];
  const flushLists = () => {
    if (listGroup.length > 0) {
      out += lists(listGroup, ctx);
      listGroup = [];
    }
  };

  for (const node of nodes) {
    if (isList(node) && !node.matches(SKIP_SELECTOR)) {
      listGroup.push(node);
      continue;
    }
    if (listGroup.length > 0 && isBlankText(node)) {
      continue;
    }
    flushLists();
    if (node.nodeType === Node.TEXT_NODE) {
      out += (node.nodeValue ?? '').replace(/ /g, ' ');
    } else if (node instanceof Element) {
      out += serializeElement(node, ctx);
    }
  }
  flushLists();
  return out;
}

/** Markdown for the contents of `root` (an element or a fragment cloned from a selection). */
export const toMarkdown = (root: Node, options: MarkdownOptions): string =>
  finalize(serializeNodes([...root.childNodes], { options, plain: false })).replace(
    /\uE002/g,
    '\n',
  );
