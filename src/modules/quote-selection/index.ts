/*
 * Quote selection.
 *
 * Text selected in a message gets "Quote", arrow and "@" buttons above it. They add the
 * selection to the message box next to the message (the thread's or the channel's) as a
 * quote: on its own, under a `label:` line that links to the original message, or under
 * `@Author mentionLabel:` with the author mentioned. Those links are kept out of the
 * message's link previews (see unfurl.ts).
 *
 * Debug from DevTools: window.slackQuoteSelection.selected() / .quote(mode)
 */
import { createLogger } from '../../core/log';
import { defineModule } from '../../core/module';
import { installQuoteButtons } from './button';
import {
  authorOf,
  composerFor,
  insertQuote,
  permalinkOf,
  selectedQuote,
  selectionHtml,
} from './quote';
import type { QuoteMode, QuoteSource } from './quote';
import { installUnfurlFilter } from './unfurl';
import './style.css';

declare global {
  interface Window {
    slackQuoteSelection?: {
      selected: () => QuoteSource | null;
      quote: (mode?: QuoteMode) => boolean;
    };
  }
}

interface Options {
  /** Text of the plain quote button: the quote without a header. */
  buttonLabel: string;
  /**
   * Text of the link to the original message above the quote of the arrow button (also its
   * tooltip); '' leaves the button out.
   */
  label: string;
  /** Text of the button that also mentions the author; '' leaves the button out. */
  mentionButtonLabel: string;
  /** Text of the link after the author's mention: `@Author mentionLabel:`. */
  mentionLabel: string;
}

const log = createLogger('quote-selection');

export default defineModule<Options>({
  title: 'Quote selection',
  setup({ buttonLabel, label, mentionButtonLabel, mentionLabel }) {
    const quote = ({ message, range }: QuoteSource, mode: QuoteMode): boolean => {
      const quill = composerFor(message);
      if (!quill) {
        log.warn('no message box next to the message', message);
        return false;
      }
      const author = mode === 'mention' ? authorOf(message) : null;
      if (mode === 'mention' && !author) {
        log.warn('no author of the message, quoting under the link without the mention', message);
      }
      let headerLabel = mode === 'plain' ? '' : label;
      if (author) {
        headerLabel = mentionLabel;
      }
      try {
        insertQuote(quill, selectionHtml(range), {
          label: headerLabel,
          permalink: headerLabel ? permalinkOf(message) : null,
          author,
        });
        return true;
      } catch (error) {
        log.error('failed to insert the quote', error);
        return false;
      }
    };

    installQuoteButtons(
      { quote: buttonLabel, quoteWithLink: label, quoteWithMention: mentionButtonLabel },
      quote,
    );
    installUnfurlFilter([label, mentionLabel].filter(Boolean));

    window.slackQuoteSelection = {
      selected: selectedQuote,
      quote: (mode = 'plain') => {
        const source = selectedQuote();
        return source ? quote(source, mode) : false;
      },
    };
  },
});
