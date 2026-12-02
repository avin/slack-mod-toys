import { createLogger } from '../../core/log';
import { toMarkdown } from './markdown';
import type { MarkdownOptions } from './markdown';
import {
  MESSAGE_LIST_SELECTOR,
  MESSAGE_SELECTOR,
  formatConversation,
  messageEntry,
} from './message';
import type { HeaderMode } from './message';

const log = createLogger('copy-as-markdown');

/** Formats that get our Markdown instead of what Slack puts there. */
const MARKDOWN_FORMATS = new Set(['text/plain', 'text/markdown']);
const EDITABLE_SELECTOR = '[contenteditable="true"], input, textarea';

/** The selected range when it is inside messages (not in the message box or elsewhere). */
const messageSelection = (): Range | null => {
  const selection = getSelection();
  if (!selection || selection.isCollapsed || selection.rangeCount === 0) {
    return null;
  }
  const range = selection.getRangeAt(0);
  const node = range.commonAncestorContainer;
  const el = node instanceof Element ? node : node.parentElement;
  if (!el || el.closest(EDITABLE_SELECTOR)) {
    return null;
  }
  return el.closest(`${MESSAGE_SELECTOR}, ${MESSAGE_LIST_SELECTOR}`) ? range : null;
};

export const selectionToMarkdown = (range: Range, options: MarkdownOptions, header: HeaderMode) => {
  const fragment = range.cloneContents();
  // Across messages the fragment holds (partial) copies of the message rows.
  const messages = [...fragment.querySelectorAll(MESSAGE_SELECTOR)];
  if (messages.length === 0) {
    return toMarkdown(fragment, options);
  }
  return formatConversation(
    messages.map((message) => messageEntry(message, options)),
    header,
  );
};

const fragmentHtml = (range: Range): string => {
  const box = document.createElement('div');
  box.append(range.cloneContents());
  return box.innerHTML;
};

/**
 * Ctrl+C on text selected in messages puts Markdown into the clipboard as plain text
 * (and as text/markdown). Slack's own copy handler still runs and keeps its rich
 * formats (text/html, slack/html), so pasting into Slack keeps working as before.
 */
export const installSelectionCopy = (options: MarkdownOptions, header: HeaderMode): void => {
  window.addEventListener(
    'copy',
    (event) => {
      const data = event.clipboardData;
      const range = messageSelection();
      if (!data || !range) {
        return;
      }
      let markdown: string;
      try {
        markdown = selectionToMarkdown(range, options, header);
      } catch (error) {
        log.error('failed to convert the selection, leaving the copy to Slack', error);
        return;
      }
      if (!markdown) {
        return;
      }

      // Slack's handler runs after this one and sets text/plain itself: keep ours.
      const setData = data.setData.bind(data);
      data.setData = (format: string, value: string) =>
        setData(format, MARKDOWN_FORMATS.has(format) ? markdown : value);
      for (const format of MARKDOWN_FORMATS) {
        setData(format, markdown);
      }

      // If nobody else handles the copy, the browser copies the selection as is and
      // drops the data set above: then take over the copy and add the HTML ourselves.
      // Slack's handler (window, bubble phase) skips prevented events, so this check
      // must run after it: a listener added now runs after every one added earlier.
      const fallback = (late: Event) => {
        window.removeEventListener('copy', fallback);
        if (late === event && !event.defaultPrevented) {
          setData('text/html', fragmentHtml(range));
          event.preventDefault();
        }
      };
      window.addEventListener('copy', fallback);
      setTimeout(() => window.removeEventListener('copy', fallback));
    },
    true,
  );
};
