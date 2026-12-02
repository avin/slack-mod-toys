import { waitFor } from '../../core/dom';
import { toMarkdown } from './markdown';
import type { MarkdownOptions } from './markdown';

export const MESSAGE_SELECTOR = '[data-qa="message_container"]';
export const MESSAGE_LIST_SELECTOR = '[data-qa="slack_kit_list"]';
export const THREAD_PANE_SELECTOR = '[data-qa="threads_flexpane"]';
export const REPLY_COUNT_SELECTOR = '[data-qa="reply_bar_count"]';
const CONTENT_SELECTOR = '[data-qa="message_content"]';
const SENDER_SELECTOR = '[data-qa="message_sender"]';
const EXPAND_SELECTOR = '[data-qa$="truncation_expand_button"]';
const EXPAND_TIMEOUT_MS = 1000;

/** What a header line is made of. */
export type HeaderMode = 'author-time' | 'author' | 'none';

export interface MessageEntry {
  ts: string | null;
  /** Null for a follow-up message that Slack shows without the author. */
  sender: string | null;
  body: string;
}

export const messageTs = (message: Element): string | null => message.getAttribute('data-msg-ts');

const senderOf = (message: Element): string | null => {
  const sender = message.querySelector(SENDER_SELECTOR);
  if (!sender) {
    return null;
  }
  return sender.getAttribute('data-stringify-text') ?? sender.textContent?.trim() ?? null;
};

/** Clicks "Show more" of a long message so that all of its text is in the DOM. */
export const expandMessage = async (message: Element): Promise<void> => {
  const button = message.querySelector<HTMLElement>(EXPAND_SELECTOR);
  if (!button) {
    return;
  }
  button.click();
  await waitFor(() => !message.querySelector(EXPAND_SELECTOR), EXPAND_TIMEOUT_MS);
};

export const messageToMarkdown = (message: Element, options: MarkdownOptions): string =>
  toMarkdown(message.querySelector(CONTENT_SELECTOR) ?? message, options);

export const messageEntry = (message: Element, options: MarkdownOptions): MessageEntry => ({
  ts: messageTs(message),
  sender: senderOf(message),
  body: messageToMarkdown(message, options),
});

const pad = (n: number): string => String(n).padStart(2, '0');
const formatDay = (d: Date): string =>
  `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const formatTime = (d: Date): string => `${pad(d.getHours())}:${pad(d.getMinutes())}`;

/**
 * Joins messages into one document. A message shown with its author gets a header
 * (`**Name** · 2026-12-02 14:03`, the date only when it changes); follow-ups don't.
 */
export const formatConversation = (entries: MessageEntry[], header: HeaderMode): string => {
  const parts: string[] = [];
  let lastDay = '';
  for (const entry of entries) {
    let title = '';
    if (header !== 'none' && entry.sender) {
      title = `**${entry.sender}**`;
      if (header === 'author-time' && entry.ts) {
        const date = new Date(Number(entry.ts) * 1000);
        const day = formatDay(date);
        title += ` · ${day === lastDay ? '' : `${day} `}${formatTime(date)}`;
        lastDay = day;
      }
    }
    const part = [title, entry.body].filter(Boolean).join('\n');
    if (part) {
      parts.push(part);
    }
  }
  return parts.join('\n\n');
};
