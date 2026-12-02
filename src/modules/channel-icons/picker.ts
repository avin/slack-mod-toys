import { isVisible, pressEscape, waitFor } from '../../core/dom';
import type { Channel, Emoji, IconStore } from './store';

const PICKER_BUTTON_SELECTOR = '[data-qa="emoji_toolbar_button"]';
const PICKER_SELECTOR = '.p-emoji_picker';
const PICKER_ITEM_SELECTOR = '.p-emoji_picker__list_item[data-name]';

interface Pick {
  channel: Channel;
  picker: HTMLElement | null;
}

const closestFromEvent = (event: Event, selector: string): HTMLElement | null =>
  event.target instanceof Element ? event.target.closest<HTMLElement>(selector) : null;

const emojiFromItem = (item: Element): Emoji | null => {
  const img = item.querySelector('img');
  const name = item.getAttribute('data-name');
  if (!img?.src || !name) return null;
  return { name, src: img.src };
};

const closePicker = () => {
  pressEscape(document.querySelector(`${PICKER_SELECTOR} input`));
};

const positionPopover = (popover: HTMLElement, anchor: Element) => {
  if (!anchor.isConnected) return;
  const a = anchor.getBoundingClientRect();
  const p = popover.getBoundingClientRect();
  const left = Math.min(a.right + 8, window.innerWidth - p.width - 8);
  const top = Math.max(8, Math.min(a.top - 60, window.innerHeight - p.height - 8));
  const leftPx = `${Math.round(Math.max(8, left))}px`;
  const topPx = `${Math.round(top)}px`;
  if (popover.style.left !== leftPx) popover.style.left = leftPx;
  if (popover.style.top !== topPx) popover.style.top = topPx;
};

/**
 * Reuses Slack's own emoji picker (the one of the message box) to choose a channel icon:
 * opens it next to the channel and intercepts the chosen emoji.
 */
export const createIconPicker = (store: IconStore) => {
  let pick: Pick | null = null;

  const finishPick = () => {
    if (!pick) return;
    pick.picker?.removeAttribute('data-sci-title');
    pick = null;
  };

  const choose = (item: Element) => {
    const emoji = emojiFromItem(item);
    if (emoji && pick) store.set(pick.channel, emoji);
    finishPick();
    closePicker();
  };

  // Swallow pointer events on emoji items while choosing an icon, so Slack
  // neither inserts the emoji into the message box nor closes the picker itself.
  const swallow = (event: Event) => {
    if (!pick) return;
    const item = closestFromEvent(event, PICKER_ITEM_SELECTOR);
    if (!item?.closest(PICKER_SELECTOR)) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    if (event.type === 'click') choose(item);
  };

  for (const type of ['pointerdown', 'mousedown', 'pointerup', 'mouseup', 'click']) {
    window.addEventListener(type, swallow, true);
  }

  window.addEventListener(
    'keydown',
    (event) => {
      if (!pick || event.key !== 'Enter') return;
      const picker = closestFromEvent(event, PICKER_SELECTOR);
      if (!picker) return;
      const item =
        picker.querySelector(
          `${PICKER_ITEM_SELECTOR}.key_selection, ${PICKER_ITEM_SELECTOR}.p-emoji_picker__list_item--a11y-selected`,
        ) ??
        (event.target instanceof Element && event.target.matches(PICKER_ITEM_SELECTOR)
          ? event.target
          : null);
      if (!item) return;
      event.preventDefault();
      event.stopImmediatePropagation();
      choose(item);
    },
    true,
  );

  const open = async (channel: Channel) => {
    if (document.querySelector(PICKER_SELECTOR)) {
      closePicker();
      await waitFor(() => !document.querySelector(PICKER_SELECTOR), 500);
    }

    const button = [...document.querySelectorAll<HTMLElement>(PICKER_BUTTON_SELECTOR)].find(
      isVisible,
    );
    if (!button) {
      alert('Channel icons: open any channel or DM so the message box is visible, then try again.');
      return;
    }

    const current: Pick = { channel, picker: null };
    pick = current;
    button.click();

    const picker = await waitFor(() => document.querySelector<HTMLElement>(PICKER_SELECTOR));
    if (!picker || pick !== current) {
      if (pick === current) finishPick();
      return;
    }

    const popover = picker.closest<HTMLElement>('.ReactModal__Content') ?? picker;
    current.picker = picker;
    picker.setAttribute('data-sci-title', `Icon for #${channel.name}`);

    // Slack re-anchors the popover to the message box whenever its size changes,
    // so keep moving it next to the channel while the icon is being chosen.
    const move = () => positionPopover(popover, channel.row);
    const observer = new MutationObserver(move);
    observer.observe(popover, { attributes: true, attributeFilter: ['style'] });
    requestAnimationFrame(move);

    const watch = setInterval(() => {
      if (pick === current && popover.isConnected) return;
      clearInterval(watch);
      observer.disconnect();
      if (pick === current) finishPick();
    }, 250);
  };

  return { open };
};
