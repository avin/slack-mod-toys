import { selectedQuote } from './quote';
import type { QuoteMode, QuoteSource } from './quote';

const GAP_PX = 6;
const EDGE_PX = 4;

// Tabler "quote" icon (MIT).
const ICON =
  '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
  '<path d="M10 11h-4a1 1 0 0 1 -1 -1v-3a1 1 0 0 1 1 -1h3a1 1 0 0 1 1 1v6c0 2.667 -1.333 4.333 -4 5"/>' +
  '<path d="M19 11h-4a1 1 0 0 1 -1 -1v-3a1 1 0 0 1 1 -1h3a1 1 0 0 1 1 1v6c0 2.667 -1.333 4.333 -4 5"/>' +
  '</svg>';

// Tabler "arrow-up-right" icon (MIT).
const LINK_ICON =
  '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
  '<path d="M17 7l-10 10"/>' +
  '<path d="M8 7l9 0l0 9"/>' +
  '</svg>';

export interface QuoteButtonLabels {
  /** The plain quote. */
  quote: string;
  /** Tooltip of the arrow button, the quote under a link to the message; '' leaves it out. */
  quoteWithLink: string;
  /** The quote with the author mentioned; '' leaves this button out. */
  quoteWithMention: string;
}

/**
 * Buttons that appear above the end of text selected in a message. They go away when
 * the selection is gone, on Escape and when the window loses focus, and follow the
 * selection when the message list scrolls.
 */
export const installQuoteButtons = (
  labels: QuoteButtonLabels,
  onQuote: (source: QuoteSource, mode: QuoteMode) => void,
) => {
  const popup = document.createElement('div');
  popup.className = 'sqs-popup';

  let current: QuoteSource | null = null;

  const hide = () => {
    current = null;
    popup.remove();
  };

  const addButton = (mode: QuoteMode, label: string, icon = '', title = '') => {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = label ? 'sqs-button' : 'sqs-button sqs-button--icon';
    button.innerHTML = icon;
    button.append(label);
    if (title) {
      button.title = title;
      button.setAttribute('aria-label', title);
    }
    // Keep the selection: a mousedown on a button would collapse it.
    button.addEventListener('mousedown', (event) => {
      event.preventDefault();
      event.stopPropagation();
    });
    button.addEventListener('click', (event) => {
      event.preventDefault();
      event.stopPropagation();
      const source = current;
      hide();
      if (source) {
        onQuote(source, mode);
      }
    });
    popup.append(button);
    return button;
  };
  let linkButton: HTMLButtonElement | null = null;
  let mentionButton: HTMLButtonElement | null = null;
  addButton('plain', labels.quote, ICON);
  if (labels.quoteWithLink) {
    linkButton = addButton('link', '', LINK_ICON, labels.quoteWithLink);
  }
  if (labels.quoteWithMention) {
    mentionButton = addButton('mention', labels.quoteWithMention);
  }

  const place = () => {
    if (!current) {
      return;
    }
    const rects = current.range.getClientRects();
    const rect = rects[rects.length - 1] ?? current.range.getBoundingClientRect();
    if (rect.bottom < 0 || rect.top > innerHeight || (rect.width === 0 && rect.height === 0)) {
      popup.style.visibility = 'hidden';
      return;
    }
    const { width, height } = popup.getBoundingClientRect();
    let top = rect.top - height - GAP_PX;
    if (top < EDGE_PX) {
      top = rect.bottom + GAP_PX;
    }
    const left = Math.min(Math.max(EDGE_PX, rect.right - width / 2), innerWidth - width - EDGE_PX);
    popup.style.top = `${top}px`;
    popup.style.left = `${left}px`;
    popup.style.visibility = '';
  };

  const show = () => {
    current = selectedQuote();
    if (!current) {
      hide();
      return;
    }
    document.body.append(popup);
    // The arrow is as wide as the "@" button: measured, since the glyph's width depends on the font.
    if (linkButton && mentionButton) {
      linkButton.style.width = '';
      const width = mentionButton.getBoundingClientRect().width;
      if (width < linkButton.getBoundingClientRect().width) {
        linkButton.style.width = `${width}px`;
      }
    }
    place();
  };
  // Let the selection settle after the mouse or key that changed it.
  const showSoon = () => setTimeout(show);

  window.addEventListener(
    'mouseup',
    (event) => {
      if (event.button === 0 && !(event.target instanceof Node && popup.contains(event.target))) {
        showSoon();
      }
    },
    true,
  );
  window.addEventListener(
    'keyup',
    (event) => {
      if (event.key === 'Shift' || event.shiftKey) {
        showSoon();
      }
    },
    true,
  );
  window.addEventListener(
    'keydown',
    (event) => {
      if (event.key === 'Escape') {
        hide();
      }
    },
    true,
  );
  document.addEventListener('selectionchange', () => {
    if (current && getSelection()?.isCollapsed !== false) {
      hide();
    }
  });
  window.addEventListener('blur', hide);
  window.addEventListener('resize', hide);

  let placing = false;
  window.addEventListener(
    'scroll',
    () => {
      if (!current || placing) {
        return;
      }
      placing = true;
      requestAnimationFrame(() => {
        placing = false;
        place();
      });
    },
    true,
  );
};
