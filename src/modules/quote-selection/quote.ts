import { isVisible } from '../../core/dom';

const MESSAGE_SELECTOR = '[data-qa="message_container"]';
/** The text of a message, without the sender, time, reactions and unfurls. */
const TEXT_SELECTOR = '[data-qa="message-text"]';
const COMPOSER_SELECTOR = '[data-qa="texty_input"]';
const PERMALINK_SELECTOR = 'a.c-timestamp';
/** Row of the message list; the rows above a follow-up message hold its author. */
const LIST_ITEM_SELECTOR = '[data-qa="virtual-list-item"]';
const SENDER_ID_SELECTOR = '[data-message-sender]';
const SENDER_NAME_SELECTOR = '[data-qa="message_sender"]';
const EDITABLE_SELECTOR = '[contenteditable="true"], input, textarea';

/** Not part of the quoted text. */
const SKIP_SELECTOR = [
  '[data-stringify-ignore]',
  '[hidden]',
  '.c-message__edited_label',
  '[data-qa$="truncation_expand_button"]',
  '[data-qa$="truncation_collapse_button"]',
].join(', ');

/** Inline formatting that `cloneContents()` leaves out when the selection is inside it. */
const INLINE_TAGS = new Set(['A', 'B', 'STRONG', 'I', 'EM', 'S', 'DEL', 'U', 'CODE']);

/** Line formats of the message box; a quoted line gets `blockquote` instead of any of them. */
const LINE_FORMATS = ['blockquote', 'code-block', 'list', 'header', 'indent', 'align', 'direction'];

// The parts of Slack's message box (Quill) that are used here.
interface Op {
  insert?: string | Record<string, unknown>;
  attributes?: Record<string, unknown>;
}
interface Delta {
  ops: Op[];
  diff(other: Delta): Delta;
}
type DeltaConstructor = new (ops: Op[]) => Delta;
export interface Quill {
  clipboard: { convert(html: string): Delta };
  getContents(): Delta;
  getLength(): number;
  updateContents(delta: Delta, source?: string): void;
  setSelection(index: number, length: number, source?: string): void;
  focus(): void;
}

/**
 * How a quote is headed: `plain` has no header, `link` goes under a `label:` link to the
 * message, `mention` under `@Author mentionLabel:`.
 */
export type QuoteMode = 'plain' | 'link' | 'mention';

export interface QuoteSource {
  message: Element;
  /** The selection, clamped to the message text. */
  range: Range;
}

const elementOf = (node: Node): Element | null =>
  node instanceof Element ? node : node.parentElement;

/** The part of `range` inside the text of `message`, or null when it holds no text. */
const clampToMessage = (range: Range, message: Element): Range | null => {
  const text = message.querySelector(TEXT_SELECTOR);
  if (!text || !range.intersectsNode(text)) {
    return null;
  }
  const clamped = document.createRange();
  clamped.selectNodeContents(text);
  if (range.compareBoundaryPoints(Range.START_TO_START, clamped) > 0) {
    clamped.setStart(range.startContainer, range.startOffset);
  }
  if (range.compareBoundaryPoints(Range.END_TO_END, clamped) < 0) {
    clamped.setEnd(range.endContainer, range.endOffset);
  }
  return clamped.toString().trim() ? clamped : null;
};

/**
 * The selected text when it lies in one message. A selection that only spills into the
 * next message (a triple click does that) still counts; one across messages does not.
 */
export const selectedQuote = (): QuoteSource | null => {
  const selection = getSelection();
  if (!selection || selection.isCollapsed || selection.rangeCount === 0) {
    return null;
  }
  const range = selection.getRangeAt(0);
  if (elementOf(range.commonAncestorContainer)?.closest(EDITABLE_SELECTOR)) {
    return null;
  }
  const messages = new Set(
    [range.startContainer, range.endContainer]
      .map((node) => elementOf(node)?.closest(MESSAGE_SELECTOR))
      .filter((message): message is Element => !!message),
  );
  const sources: QuoteSource[] = [];
  for (const message of messages) {
    const clamped = clampToMessage(range, message);
    if (clamped) {
      sources.push({ message, range: clamped });
    }
  }
  return sources.length === 1 ? (sources[0] ?? null) : null;
};

/** HTML of the selection, wrapped in the inline formatting it sits in. */
export const selectionHtml = (range: Range): string => {
  const box = document.createElement('div');
  box.append(range.cloneContents());
  box.querySelectorAll(SKIP_SELECTOR).forEach((el) => el.remove());
  let html = box.innerHTML;
  for (
    let el = elementOf(range.commonAncestorContainer);
    el && !el.matches(TEXT_SELECTOR);
    el = el.parentElement
  ) {
    if (INLINE_TAGS.has(el.tagName)) {
      const wrapper = el.cloneNode(false) as Element;
      wrapper.innerHTML = html;
      html = wrapper.outerHTML;
    }
  }
  return html;
};

/** Link to the message, the one its time points to. */
export const permalinkOf = (message: Element): string | null =>
  message.querySelector<HTMLAnchorElement>(PERMALINK_SELECTOR)?.href ?? null;

/**
 * Of several message boxes, the closest one below the message: in the Threads view every
 * thread has its own box under its messages. The first one when none is below.
 */
const closestBelow = (message: Element, inputs: Element[]): Element | undefined => {
  const top = message.getBoundingClientRect().top;
  let best: Element | undefined;
  let bestTop = Infinity;
  for (const input of inputs) {
    const inputTop = input.getBoundingClientRect().top;
    if (inputTop >= top && inputTop < bestTop) {
      best = input;
      bestTop = inputTop;
    }
  }
  return best ?? inputs[0];
};

/**
 * Slack's message box next to the message: the thread's for a reply (in the thread pane or
 * the Threads view), the channel's otherwise.
 */
export const composerFor = (message: Element): Quill | null => {
  for (let el = message.parentElement; el; el = el.parentElement) {
    const inputs = [...el.querySelectorAll(COMPOSER_SELECTOR)].filter(
      (candidate) => !candidate.closest(MESSAGE_SELECTOR) && isVisible(candidate),
    );
    const input = closestBelow(message, inputs);
    if (input) {
      const container = input.closest('.ql-container') as (Element & { __quill?: Quill }) | null;
      return container?.__quill ?? null;
    }
  }
  return null;
};

const inlineAttributes = (attributes?: Record<string, unknown>) => {
  if (!attributes) {
    return undefined;
  }
  const inline = { ...attributes };
  for (const format of LINE_FORMATS) {
    delete inline[format];
  }
  return Object.keys(inline).length > 0 ? inline : undefined;
};

const isNewline = (op: Op | undefined) => op?.insert === '\n';

/** Every line of `delta` as a quote line, without empty lines at the edges. */
const quoteLines = (delta: Delta): Op[] => {
  const ops: Op[] = [];
  for (const op of delta.ops) {
    if (typeof op.insert !== 'string') {
      ops.push({ insert: op.insert, attributes: inlineAttributes(op.attributes) });
      continue;
    }
    op.insert.split('\n').forEach((part, i) => {
      if (i > 0) {
        ops.push({ insert: '\n', attributes: { blockquote: true } });
      }
      if (part) {
        ops.push({ insert: part, attributes: inlineAttributes(op.attributes) });
      }
    });
  }
  while (ops.length > 0 && isNewline(ops[0])) {
    ops.shift();
  }
  while (ops.length > 0 && isNewline(ops[ops.length - 1])) {
    ops.pop();
  }
  ops.push({ insert: '\n', attributes: { blockquote: true } });
  return ops;
};

export interface Author {
  id: string;
  name: string;
}

/**
 * Author of the message. A follow-up message is shown without one, so it comes from the
 * closest message above that has it.
 */
export const authorOf = (message: Element): Author | null => {
  for (
    let item: Element | null = message.closest(LIST_ITEM_SELECTOR) ?? message;
    item;
    item = item.previousElementSibling
  ) {
    const sender = item.querySelector<HTMLElement>(SENDER_ID_SELECTOR);
    const id = sender?.dataset.messageSender;
    if (sender && id) {
      const name =
        item.querySelector(SENDER_NAME_SELECTOR)?.getAttribute('data-stringify-text') ??
        sender.textContent?.trim() ??
        '';
      return name ? { id, name } : null;
    }
  }
  return null;
};

/** The mention in Slack's own markup, so that its paste conversion makes a real mention. */
const mentionHtml = ({ id, name }: Author): string => {
  const link = document.createElement('a');
  const label = `@${name}`;
  link.className = 'c-link c-member_slug c-member_slug--link';
  link.href = `/team/${id}`;
  link.dataset.memberId = id;
  link.dataset.memberLabel = label;
  link.dataset.stringifyType = 'mention';
  link.dataset.stringifyId = id;
  link.dataset.stringifyLabel = label;
  link.textContent = label;
  return link.outerHTML;
};

export interface QuoteHeader {
  /** Text of the link to the message; '' leaves the header out. */
  label: string;
  permalink: string | null;
  /** Mentioned before the link: `@Name label:`. */
  author?: Author | null;
}

/**
 * Adds the quote to the end of the message box: a `label:` line linking to the message
 * (`@Name label:` with an author), the quote, and an empty line for the reply with the
 * cursor on it. Mentions, emoji and inline formatting come through Slack's own paste
 * conversion.
 */
export const insertQuote = (
  quill: Quill,
  html: string,
  { label, permalink, author }: QuoteHeader,
): void => {
  const current = quill.getContents();
  const Delta = current.constructor as DeltaConstructor;
  const header: Op[] = [];
  if (label) {
    if (author) {
      header.push(...quill.clipboard.convert(mentionHtml(author)).ops, { insert: ' ' });
    }
    header.push(
      permalink ? { insert: label, attributes: { link: permalink } } : { insert: label },
      { insert: ':\n' },
    );
  }
  // An empty box holds a single newline; otherwise the quote goes after the last line.
  const before = quill.getLength() > 1 ? current.ops : [];
  const next = new Delta([
    ...before,
    ...header,
    ...quoteLines(quill.clipboard.convert(html)),
    { insert: '\n' },
  ]);
  quill.updateContents(current.diff(next), 'user');
  quill.focus();
  quill.setSelection(quill.getLength() - 1, 0, 'user');
};
