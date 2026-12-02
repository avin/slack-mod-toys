import { closestFromEvent, cssString, waitFor } from '../../core/dom';
import { MENU_SEPARATOR_CLASS, makeMenuItem } from '../../core/menu';
import { MESSAGE_SELECTOR, THREAD_PANE_SELECTOR, messageTs } from './message';
import { hasThread, threadRoot } from './thread';

const MORE_ACTIONS_SELECTOR = '[data-qa="more_message_actions"]';
/** "⋮" in the header of the thread pane. */
const THREAD_MORE_SELECTOR = '[data-qa="secondary-header-more"]';
const MENU_SELECTOR = '[data-qa="menu_items"][role="menu"]';
/** Items that only the message actions menu has. */
const MESSAGE_MENU_ITEM_SELECTOR = '[data-qa="copy_link"], [data-qa="copy_text"]';
/** Our items go right after Slack's "Copy message", or after "Copy link". */
const ANCHOR_WRAPPER_SELECTORS = ['[data-qa="copy_text-wrapper"]', '[data-qa="copy_link-wrapper"]'];
const ITEM_CLASS = 'scm-menu-item';
const MENU_TIMEOUT_MS = 1500;

export interface MessageMenuActions {
  copyMessage: (message: Element) => void;
  copyThread: (message: Element) => void;
}

const findMessageMenu = (): Element | undefined =>
  [...document.querySelectorAll(MENU_SELECTOR)].find((menu) =>
    menu.querySelector(MESSAGE_MENU_ITEM_SELECTOR),
  );

/** The message again by its timestamp, in case the list re-rendered it while the menu was open. */
const resolveMessage = (message: Element, ts: string | null): Element | null => {
  if (message.isConnected || !ts) {
    return message.isConnected ? message : null;
  }
  return document.querySelector(`${MESSAGE_SELECTOR}[data-msg-ts=${cssString(ts)}]`);
};

/**
 * Adds "Copy as Markdown" and "Copy thread as Markdown" to the "More actions" menu
 * of messages.
 */
export const installMessageMenu = (actions: MessageMenuActions): void => {
  // The actions toolbar may be rendered outside the message, so remember the hovered one.
  let hovered: Element | null = null;
  window.addEventListener(
    'mouseover',
    (event) => {
      const message = closestFromEvent(event, MESSAGE_SELECTOR);
      if (message) {
        hovered = message;
      }
    },
    { capture: true, passive: true },
  );

  const inject = (menu: Element, message: Element) => {
    if (menu.querySelector(`.${ITEM_CLASS}`)) {
      return;
    }
    const ts = messageTs(message);
    const run = (action: (message: Element) => void) => () => {
      const target = resolveMessage(message, ts);
      if (target) {
        action(target);
      }
    };

    const items = [
      makeMenuItem({
        label: 'Copy as Markdown',
        qa: 'scm_copy_markdown',
        className: ITEM_CLASS,
        compact: true,
        onClick: run(actions.copyMessage),
      }),
    ];
    if (hasThread(message)) {
      items.push(
        makeMenuItem({
          label: 'Copy thread as Markdown',
          qa: 'scm_copy_thread_markdown',
          className: ITEM_CLASS,
          compact: true,
          onClick: run(actions.copyThread),
        }),
      );
    }

    const anchor = ANCHOR_WRAPPER_SELECTORS.map((selector) => menu.querySelector(selector)).find(
      Boolean,
    );
    if (anchor) {
      anchor.after(...items);
    } else {
      menu.append(...items);
    }
  };

  window.addEventListener(
    'click',
    async (event) => {
      const button = closestFromEvent(event, MORE_ACTIONS_SELECTOR);
      if (!button) {
        return;
      }
      const message = button.closest(MESSAGE_SELECTOR) ?? hovered;
      if (!message) {
        return;
      }
      const menu = await waitFor(findMessageMenu, MENU_TIMEOUT_MS);
      if (menu) {
        inject(menu, message);
      }
    },
    true,
  );
};

/**
 * Adds "Copy thread as Markdown" to the "⋮" menu in the header of the thread pane.
 * That menu's items have no distinctive `data-qa`, so it is recognised as the menu
 * that opens after a click on the pane's "⋮"; the item goes at the end of its first group.
 */
export const installThreadMenu = (copyThread: (message: Element) => void): void => {
  window.addEventListener(
    'click',
    async (event) => {
      const button = closestFromEvent(event, THREAD_MORE_SELECTOR);
      const pane = button?.closest(THREAD_PANE_SELECTOR);
      if (!pane) {
        return;
      }
      // This listener runs before Slack opens the menu: any menu open now is not ours.
      const before = new Set(document.querySelectorAll(MENU_SELECTOR));
      const menu = await waitFor(
        () => [...document.querySelectorAll(MENU_SELECTOR)].find((m) => !before.has(m)),
        MENU_TIMEOUT_MS,
      );
      if (!menu || menu.querySelector(`.${ITEM_CLASS}`)) {
        return;
      }

      const item = makeMenuItem({
        label: 'Copy thread as Markdown',
        qa: 'scm_copy_thread_markdown',
        className: ITEM_CLASS,
        onClick: () => {
          const root = threadRoot(pane);
          if (root) {
            copyThread(root);
          }
        },
      });
      const separator = menu.querySelector(`:scope > .${MENU_SEPARATOR_CLASS}`);
      if (separator) {
        separator.before(item);
      } else {
        menu.append(item);
      }
    },
    true,
  );
};
