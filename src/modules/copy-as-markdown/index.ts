/*
 * Copy as Markdown.
 *
 * "More actions" (⋮) of a message gets "Copy as Markdown" and, for threads,
 * "Copy thread as Markdown"; the "⋮" menu of the thread pane gets the latter too.
 * With `selectionCopy` on, Ctrl+C on text selected in messages also puts Markdown
 * into the clipboard instead of plain text.
 *
 * Debug from DevTools: window.slackCopyAsMarkdown.message(el) / .thread(el) / .selection()
 */
import { createLogger } from '../../core/log';
import { defineModule } from '../../core/module';
import { showToast, writeClipboard } from './clipboard';
import type { EmojiMode, MarkdownOptions } from './markdown';
import { expandMessage, formatConversation, messageToMarkdown } from './message';
import type { HeaderMode } from './message';
import { installMessageMenu, installThreadMenu } from './menu';
import { installSelectionCopy, selectionToMarkdown } from './selection';
import { collectThread } from './thread';
import './style.css';

declare global {
  interface Window {
    slackCopyAsMarkdown?: {
      message: (message: Element) => string;
      selection: () => string | null;
      thread: (message: Element) => Promise<string | null>;
    };
  }
}

interface Options {
  /** Header of each message in a copied thread or multi-message selection. */
  header: HeaderMode;
  /** Standard emoji as characters (👍) or as Slack codes (:+1:). Custom emoji are always codes. */
  emoji: EmojiMode;
  /** Ctrl+C on text selected in messages copies Markdown. Turn off if it misbehaves. */
  selectionCopy: boolean;
}

const log = createLogger('copy-as-markdown');

const copy = async (markdown: string, done: string) => {
  if (!markdown) {
    showToast('Nothing to copy');
    return;
  }
  showToast((await writeClipboard(markdown)) ? done : 'Could not write to the clipboard');
};

export default defineModule<Options>({
  title: 'Copy as Markdown',
  setup({ header, emoji, selectionCopy }) {
    const options: MarkdownOptions = { emoji };

    const copyThread = async (message: Element) => {
      showToast('Collecting the thread…');
      try {
        const entries = await collectThread(message, options);
        if (!entries) {
          showToast('Could not open the thread');
          return;
        }
        await copy(
          formatConversation(entries, header),
          `Copied ${entries.length} messages as Markdown`,
        );
      } catch (error) {
        log.error('failed to copy the thread', error);
        showToast('Could not copy the thread');
      }
    };

    installMessageMenu({
      copyMessage: async (message) => {
        await expandMessage(message);
        await copy(messageToMarkdown(message, options), 'Copied as Markdown');
      },
      copyThread,
    });
    installThreadMenu(copyThread);

    if (selectionCopy) {
      installSelectionCopy(options, header);
    }

    window.slackCopyAsMarkdown = {
      message: (message) => messageToMarkdown(message, options),
      selection: () => {
        const selection = getSelection();
        return selection?.rangeCount
          ? selectionToMarkdown(selection.getRangeAt(0), options, header)
          : null;
      },
      thread: async (message) => {
        const entries = await collectThread(message, options);
        return entries && formatConversation(entries, header);
      },
    };
  },
});
