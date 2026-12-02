import { cssString, waitFor } from '../../core/dom';
import type { MarkdownOptions } from './markdown';
import {
  MESSAGE_LIST_SELECTOR,
  MESSAGE_SELECTOR,
  REPLY_COUNT_SELECTOR,
  THREAD_PANE_SELECTOR,
  expandMessage,
  messageEntry,
  messageTs,
} from './message';
import type { MessageEntry } from './message';

const ROOT_SELECTOR = '.c-message_kit__thread_message--root';
const SCROLLER_SELECTOR = '.c-scrollbar__hider';
const OPEN_TIMEOUT_MS = 5000;
/** Time for the virtual list to render rows after a scroll. */
const SETTLE_MS = 150;
/** Time for the next batch of replies to load after reaching the top or the bottom. */
const LOAD_WAIT_MS = 400;
/** Batches of older replies to wait for at most (Slack loads a long thread in parts). */
const MAX_LOADS = 100;
/** Part of the visible height scrolled per step, so that rows overlap between steps. */
const SCROLL_STEP = 0.7;
const MAX_STEPS = 500;

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/** The thread pane with this message's thread, opening it from the reply bar when needed. */
const openThreadPane = async (message: Element): Promise<Element | null> => {
  const own = message.closest(THREAD_PANE_SELECTOR);
  if (own) {
    return own;
  }
  const ts = messageTs(message);
  const replies = message.querySelector<HTMLElement>(REPLY_COUNT_SELECTOR);
  if (!ts || !replies) {
    return null;
  }
  // A long thread opens scrolled to the end, with the root out of the DOM; the
  // replies' time links still name the thread: `.../p123?thread_ts=<root ts>`.
  const showsThread = [
    `${ROOT_SELECTOR}[data-msg-ts=${cssString(ts)}]`,
    `${MESSAGE_SELECTOR} a.c-timestamp[href*=${cssString(`thread_ts=${ts}`)}]`,
  ].join(', ');
  const findPane = () =>
    [...document.querySelectorAll(THREAD_PANE_SELECTOR)].find((pane) =>
      pane.querySelector(showsThread),
    ) ?? null;

  const open = findPane();
  if (open) {
    return open;
  }
  replies.click();
  return waitFor(findPane, OPEN_TIMEOUT_MS);
};

/**
 * Scrolls the thread list to its first message. A long thread opens at its end and
 * loads older replies in batches while scrolled to the top, so keep scrolling up
 * until the root message shows up or nothing more loads.
 */
const scrollToStart = async (pane: Element, scroller: Element): Promise<void> => {
  let lastHeight = -1;
  for (let load = 0; load < MAX_LOADS; load++) {
    scroller.scrollTop = 0;
    // oxlint-disable-next-line no-await-in-loop
    await sleep(LOAD_WAIT_MS);
    if (pane.querySelector(ROOT_SELECTOR)) {
      return;
    }
    if (scroller.scrollTop === 0 && scroller.scrollHeight === lastHeight) {
      return;
    }
    lastHeight = scroller.scrollHeight;
  }
};

/**
 * Collects every message of the thread that `message` is the root of or belongs to.
 * The thread list is virtualized (only visible rows are in the DOM), so it is
 * scrolled from top to bottom and rows are picked up on the way.
 */
export const collectThread = async (
  message: Element,
  options: MarkdownOptions,
): Promise<MessageEntry[] | null> => {
  const pane = await openThreadPane(message);
  if (!pane) {
    return null;
  }

  const entries = new Map<string, MessageEntry>();
  const pickUp = async () => {
    for (const row of pane.querySelectorAll(MESSAGE_SELECTOR)) {
      const ts = messageTs(row);
      if (!ts || entries.has(ts) || row.getAttribute('data-qa-placeholder') === 'true') {
        continue;
      }
      // One at a time: expanding a message changes the layout of the rows below it.
      // oxlint-disable-next-line no-await-in-loop
      await expandMessage(row);
      entries.set(ts, messageEntry(row, options));
    }
  };

  const scroller = pane.querySelector(MESSAGE_LIST_SELECTOR)?.closest(SCROLLER_SELECTOR);
  if (scroller && scroller.scrollHeight > scroller.clientHeight) {
    const saved = scroller.scrollTop;
    await scrollToStart(pane, scroller);
    await pickUp();
    for (let step = 0; step < MAX_STEPS; step++) {
      if (scroller.scrollTop + scroller.clientHeight >= scroller.scrollHeight - 1) {
        // At the bottom: newer replies may still be loading below.
        const height = scroller.scrollHeight;
        // oxlint-disable-next-line no-await-in-loop
        await sleep(LOAD_WAIT_MS);
        if (scroller.scrollHeight === height) {
          break;
        }
      }
      scroller.scrollTop += Math.max(100, scroller.clientHeight * SCROLL_STEP);
      // oxlint-disable-next-line no-await-in-loop
      await sleep(SETTLE_MS);
      // oxlint-disable-next-line no-await-in-loop
      await pickUp();
    }
    scroller.scrollTop = saved;
  } else {
    await pickUp();
  }

  // Message timestamps have a fixed width, so string order is time order.
  return [...entries.values()].toSorted((a, b) => (a.ts ?? '').localeCompare(b.ts ?? ''));
};

/** Whether the message is in a thread or starts one. */
export const hasThread = (message: Element): boolean =>
  message.closest(THREAD_PANE_SELECTOR) !== null ||
  message.querySelector(REPLY_COUNT_SELECTOR) !== null;

/** The first message of the thread shown in a thread pane. */
export const threadRoot = (pane: Element): Element | null =>
  pane.querySelector(ROOT_SELECTOR) ?? pane.querySelector(MESSAGE_SELECTOR);
