import { closestFromEvent, waitFor } from '../../core/dom';
import { MENU_SEPARATOR_CLASS, makeMenuItem, makeMenuSeparator } from '../../core/menu';
import type { Channel, IconStore } from './store';

const ROW_SELECTOR = '[data-qa-channel-sidebar-channel-id]';
const MENU_SELECTOR = '[data-qa="menu_items"][role="menu"]';
const CHANNEL_MENU_ITEM_SELECTOR = '[data-qa^="channel_ctx_"]';
/** Our items go right before the group with "Open in split view" / "Leave". */
const ANCHOR_ITEM_SELECTOR =
  '[data-qa="channel_ctx_open_split"], [data-qa="channel_ctx_menu_leave"]';
const ITEM_CLASS = 'sci-menu-item';
const MENU_TIMEOUT_MS = 1500;
/** DMs and group DMs have no "#" icon to replace. */
const UNSUPPORTED_TYPES = new Set(['im', 'mpim']);

const channelFromRow = (row: Element): Channel => ({
  id: row.getAttribute('data-qa-channel-sidebar-channel-id') ?? '',
  type: row.getAttribute('data-qa-channel-sidebar-channel-type'),
  name: (row.querySelector('.p-channel_sidebar__name')?.textContent ?? '').trim(),
  row,
});

const findChannelMenu = (): Element | undefined =>
  [...document.querySelectorAll(MENU_SELECTOR)].find((menu) =>
    menu.querySelector(CHANNEL_MENU_ITEM_SELECTOR),
  );

/** The element to insert our items before (the separator of the anchor group), or null for the end. */
const findInsertionPoint = (menu: Element): Element | null => {
  const anchorItem = menu.querySelector(ANCHOR_ITEM_SELECTOR);
  const anchorLi = anchorItem && [...menu.children].find((child) => child.contains(anchorItem));
  if (!anchorLi) {
    return null;
  }
  const prev = anchorLi.previousElementSibling;
  return prev?.classList.contains(MENU_SEPARATOR_CLASS) ? prev : anchorLi;
};

/**
 * Adds "Set / Change / Remove channel icon" to the context menu of sidebar channels.
 */
export const installContextMenu = (store: IconStore, openPicker: (channel: Channel) => void) => {
  const injectMenu = (menu: Element, channel: Channel) => {
    if (menu.querySelector(`.${ITEM_CLASS}`)) {
      return;
    }

    const current = store.get(channel.id);
    const nodes = [
      makeMenuSeparator(ITEM_CLASS),
      makeMenuItem({
        label: current ? 'Change channel icon…' : 'Set channel icon…',
        qa: 'sci_set_icon',
        className: ITEM_CLASS,
        iconSrc: current?.src,
        onClick: () => openPicker(channel),
      }),
    ];
    if (current) {
      nodes.push(
        makeMenuItem({
          label: 'Remove channel icon',
          qa: 'sci_remove_icon',
          className: ITEM_CLASS,
          onClick: () => store.remove(channel.id),
        }),
      );
    }

    const before = findInsertionPoint(menu);
    if (before) {
      before.before(...nodes);
    } else {
      menu.append(...nodes);
    }
  };

  window.addEventListener(
    'contextmenu',
    async (event) => {
      const row = closestFromEvent(event, ROW_SELECTOR);
      if (!row) {
        return;
      }
      const channel = channelFromRow(row);
      if (!channel.id || (channel.type && UNSUPPORTED_TYPES.has(channel.type))) {
        return;
      }

      store.rename(channel.id, channel.name);

      const menu = await waitFor(findChannelMenu, MENU_TIMEOUT_MS);
      if (menu) {
        injectMenu(menu, channel);
      }
    },
    true,
  );
};
