/*
 * Slack rich_text blocks (the `blocks` field of chat.postMessage) ⇄ the text the LLM sees.
 *
 * Every run of inline elements (a paragraph, a list item) is a segment. One segment goes
 * as is; several go as <p>…</p>, one per line, in order. Inside a segment:
 *   <x id="N"/>          an element that must not change: mention, emoji, channel, inline
 *                        code, a bare URL, a link to a Slack message (the "Ранее писали"
 *                        of quote-selection), anything unknown. Restored verbatim.
 *   <b> <i> <s> <u>      bold, italic, strikethrough, underline
 *   <a id="N">…</a>      another link with text; the URL stays on our side
 *   &lt; &gt; &amp;      escaped characters of the text itself
 *
 * What never reaches the LLM, not even as text: quotes (rich_text_quote) and code blocks
 * (rich_text_preformatted) are left out, inline code becomes a placeholder. Passwords and
 * the like can go there safely.
 */

type Style = Record<string, boolean>;

interface InlineElement {
  type: string;
  text?: string;
  url?: string;
  style?: Style;
  [key: string]: unknown;
}

interface Container {
  type: string;
  elements?: unknown[];
  [key: string]: unknown;
}

interface Segment {
  elements: InlineElement[];
  leading: string;
  trailing: string;
  markup: string;
}

export interface Markup {
  /** What the LLM gets. */
  text: string;
  /** Builds the blocks back from the LLM's answer. Throws when the markup broke. */
  restore(answer: string): unknown[];
}

const STYLE_TAGS = { bold: 'b', italic: 'i', strike: 's', underline: 'u' } as const;
type TagStyle = keyof typeof STYLE_TAGS;
const TAG_STYLES = Object.keys(STYLE_TAGS) as TagStyle[];
const TAG_TO_STYLE: Record<string, TagStyle> = {
  b: 'bold',
  i: 'italic',
  s: 'strike',
  u: 'underline',
};

/** Containers whose inline elements are proofread; quotes and code blocks stay out. */
const TEXT_CONTAINERS = new Set(['rich_text_section']);

const TOKEN =
  /<x\s+id\s*=\s*["']?(\d+)["']?\s*\/?>|<a\s+id\s*=\s*["']?(\d+)["']?\s*>|<\/a\s*>|<(\/?)([bisu])\s*>/gi;

/** A link to a Slack message: its text is a label (like "Ранее писали"), not prose. */
const MESSAGE_LINK = /\/archives\/[^/?#]+\/p\d+/;

const escapeText = (text: string): string =>
  text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

const unescapeText = (text: string): string =>
  text
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&amp;/g, '&');

const isPlainStyle = (style: Style | undefined): boolean =>
  !style || Object.keys(style).every((key) => TAG_STYLES.includes(key as TagStyle));

const wrapStyle = (text: string, style: Style | undefined): string =>
  TAG_STYLES.toReversed().reduce(
    (inner, key) => (style?.[key] ? `<${STYLE_TAGS[key]}>${inner}</${STYLE_TAGS[key]}>` : inner),
    text,
  );

const sameStyle = (a: Style | undefined, b: Style | undefined): boolean =>
  JSON.stringify(a ?? {}) === JSON.stringify(b ?? {});

/** Collects the inline-element arrays of `blocks` that hold proofreadable text. */
const collectContainers = (blocks: unknown[]): Container[] => {
  const found: Container[] = [];
  const visit = (node: Container) => {
    if (TEXT_CONTAINERS.has(node.type)) {
      found.push(node);
      return;
    }
    if (node.type === 'rich_text' || node.type === 'rich_text_list') {
      (node.elements ?? []).forEach((child) => visit(child as Container));
    }
  };
  blocks.forEach((block) => visit(block as Container));
  return found;
};

export const toMarkup = (blocks: unknown[]): Markup => {
  const copy = structuredClone(blocks);
  const containers = collectContainers(copy);
  const placeholders: InlineElement[] = [];
  const links: string[] = [];

  const placeholder = (element: InlineElement): string => {
    placeholders.push(element);
    return `<x id="${placeholders.length}"/>`;
  };
  const linkId = (url: string): number => {
    const index = links.indexOf(url);
    if (index >= 0) {
      return index + 1;
    }
    links.push(url);
    return links.length;
  };

  const segments: Segment[] = containers.map((container) => {
    const elements = (container.elements ?? []) as InlineElement[];
    const markup = elements
      .map((element) => {
        if (
          element.type === 'text' &&
          typeof element.text === 'string' &&
          isPlainStyle(element.style)
        ) {
          return wrapStyle(escapeText(element.text), element.style);
        }
        if (
          element.type === 'link' &&
          typeof element.url === 'string' &&
          !MESSAGE_LINK.test(element.url) &&
          element.text &&
          isPlainStyle(element.style)
        ) {
          return `<a id="${linkId(element.url)}">${wrapStyle(escapeText(element.text), element.style)}</a>`;
        }
        return placeholder(element);
      })
      .join('');
    const leading = /^\s*/.exec(markup)?.[0] ?? '';
    const trailing = markup.length > leading.length ? (/\s*$/.exec(markup)?.[0] ?? '') : '';
    return {
      elements,
      leading,
      trailing,
      markup: markup.slice(leading.length, markup.length - trailing.length),
    };
  });

  const text =
    segments.length === 1
      ? (segments[0]?.markup ?? '')
      : segments.map((s) => `<p>${s.markup}</p>`).join('\n');

  const parseSegment = (markup: string, used: Map<number, number>): InlineElement[] => {
    const result: InlineElement[] = [];
    const active = new Set<TagStyle>();
    let link: string | null = null;

    const pushText = (raw: string) => {
      if (!raw) {
        return;
      }
      const value = unescapeText(raw);
      const style: Style = {};
      for (const key of TAG_STYLES) {
        if (active.has(key)) {
          style[key] = true;
        }
      }
      const hasStyle = Object.keys(style).length > 0;
      const element: InlineElement = link
        ? { type: 'link', url: link, text: value }
        : { type: 'text', text: value };
      if (hasStyle) {
        element.style = style;
      }
      const last = result.at(-1);
      if (
        last &&
        last.type === element.type &&
        last.url === element.url &&
        sameStyle(last.style, element.style)
      ) {
        last.text = (last.text ?? '') + value;
        return;
      }
      result.push(element);
    };

    let cursor = 0;
    for (const match of markup.matchAll(TOKEN)) {
      pushText(markup.slice(cursor, match.index));
      cursor = match.index + match[0].length;
      const [whole, placeholderId, linkIdText, closing, tag] = match;
      if (placeholderId) {
        const id = Number(placeholderId);
        const kept = placeholders[id - 1];
        if (!kept) {
          throw new Error(`the model invented ${whole}`);
        }
        used.set(id, (used.get(id) ?? 0) + 1);
        result.push(structuredClone(kept));
      } else if (linkIdText) {
        link = links[Number(linkIdText) - 1] ?? null;
      } else if (whole.startsWith('</a')) {
        link = null;
      } else if (tag) {
        const key = TAG_TO_STYLE[tag.toLowerCase()];
        if (key && closing) {
          active.delete(key);
        } else if (key) {
          active.add(key);
        }
      }
    }
    pushText(markup.slice(cursor));
    return result;
  };

  const restore = (answer: string): unknown[] => {
    let parts: string[];
    if (segments.length === 1) {
      parts = [answer];
    } else {
      parts = [...answer.matchAll(/<p>([\s\S]*?)<\/p>/gi)].map((m) => m[1] ?? '');
      if (parts.length !== segments.length) {
        throw new Error(
          `the model returned ${parts.length} paragraphs instead of ${segments.length}`,
        );
      }
    }

    const used = new Map<number, number>();
    const rebuilt = parts.map((part) => parseSegment(part.trim(), used));
    for (let id = 1; id <= placeholders.length; id++) {
      const count = used.get(id) ?? 0;
      if (count !== 1) {
        throw new Error(
          count ? `the model duplicated <x id="${id}"/>` : `the model dropped <x id="${id}"/>`,
        );
      }
    }

    const result = structuredClone(copy);
    collectContainers(result).forEach((container, index) => {
      const segment = segments[index];
      const elements = rebuilt[index];
      if (!segment || !elements) {
        return;
      }
      // Whitespace around a segment (e.g. the "\n" before a list) is not the model's business.
      if (segment.leading) {
        elements.unshift({ type: 'text', text: unescapeText(segment.leading) });
      }
      if (segment.trailing) {
        elements.push({ type: 'text', text: unescapeText(segment.trailing) });
      }
      container.elements = mergeTexts(elements);
    });
    return result;
  };

  return { text, restore };
};

/** Joins neighbouring unstyled text elements (e.g. restored whitespace with the text next to it). */
const mergeTexts = (elements: InlineElement[]): InlineElement[] =>
  elements.reduce<InlineElement[]>((out, element) => {
    const last = out.at(-1);
    if (
      last &&
      last.type === 'text' &&
      element.type === 'text' &&
      sameStyle(last.style, element.style)
    ) {
      last.text = (last.text ?? '') + (element.text ?? '');
    } else {
      out.push(element);
    }
    return out;
  }, []);

/** True when the text has anything to proofread besides markup, digits and punctuation. */
export const hasWords = (markup: string): boolean =>
  /\p{L}/u.test(markup.replace(/<[^>]*>/g, '').replace(/&(?:lt|gt|amp);/g, ''));

/** Every run of inline elements in document order, code blocks included. */
const inlineRuns = (blocks: unknown[]): InlineElement[][] => {
  const runs: InlineElement[][] = [];
  const visit = (node: Container) => {
    if (node.type === 'rich_text' || node.type === 'rich_text_list') {
      (node.elements ?? []).forEach((child) => visit(child as Container));
    } else if (Array.isArray(node.elements)) {
      runs.push(node.elements as InlineElement[]);
    }
  };
  blocks.forEach((block) => visit(block as Container));
  return runs;
};

const escapeRegExp = (text: string): string => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/**
 * "! text": a message that starts with the prefix and whitespace goes out without
 * correction. Returns the blocks with the prefix (and the whitespace after it) removed,
 * or null when the message does not start with it. "!text" and a lone "!" are not a
 * prefix, and neither is anything that would leave the message empty.
 */
export const stripSkipPrefix = (blocks: unknown[], prefix: string): unknown[] | null => {
  if (!prefix) {
    return null;
  }
  const copy = structuredClone(blocks);
  const runs = inlineRuns(copy);
  const first = runs[0]?.[0];
  if (first?.type !== 'text' || typeof first.text !== 'string') {
    return null;
  }
  const marker = new RegExp(`^\\s*${escapeRegExp(prefix)}\\s+`).exec(first.text);
  if (!marker) {
    return null;
  }
  first.text = first.text.slice(marker[0].length);
  if (!first.text) {
    runs[0]?.shift();
  }
  const hasContent = runs.some((run) =>
    run.some((element) => element.type !== 'text' || /\S/.test(element.text ?? '')),
  );
  return hasContent ? copy : null;
};
