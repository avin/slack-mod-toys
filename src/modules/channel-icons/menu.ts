import { closestFromEvent, pressEscape, waitFor } from '../../core/dom';
import type { Channel, IconStore } from './store';

const ROW_SELECTOR = '[data-qa-channel-sidebar-channel-id]';
const MENU_SELECTOR = '[data-qa="menu_items"][role="menu"]';
const CHANNEL_MENU_ITEM_SELECTOR = '[data-qa^="channel_ctx_"]';
/** Our items go right before the group with "Open in split view" / "Leave". */
const ANCHOR_ITEM_SELECTOR =
  '[data-qa="channel_ctx_open_split"], [data-qa="channel_ctx_menu_leave"]';
const SEPARATOR_CLASS = 'c-menu_separator__li';
const ITEM_CLASS = 'sci-menu-item';
const MENU_TIMEOUT_MS = 1500;
/** DMs and group DMs have no "#" icon to replace. */
const UNSUPPORTED_TYPES = new Set(['im', 'mpim']);

interface MenuItemProps {
  label: string;
  qa: string;
  iconSrc?: string;
  onClick: () => void;
}

const channelFromRow = (row: Element): Channel => ({
  id: row.getAttribute('data-qa-channel-sidebar-channel-id') ?? '',
  type: row.getAttribute('data-qa-channel-sidebar-channel-type'),
  name: (row.querySelector('.p-channel_sidebar__name')?.textContent ?? '').trim(),
  row,
});

/** Builds an item with the same markup and behaviour as Slack's own context menu items. */
const makeMenuItem = ({ label, qa, iconSrc, onClick }: MenuItemProps): HTMLElement => {
  const li = document.createElement('div');
  li.className = `c-menu_item__li ${ITEM_CLASS}`;
  li.setAttribute('data-qa', `${qa}-wrapper`);

  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'c-button-unstyled c-menu_item__button';
  button.setAttribute('role', 'menuitem');
  button.setAttribute('tabindex', '-1');
  button.setAttribute('data-qa', qa);

  const icon = document.createElement('div');
  icon.className = 'c-menu_item__icon sci-menu-item__icon';
  icon.setAttribute('role', 'presentation');
  if (iconSrc) {
    const img = document.createElement('img');
    img.src = iconSrc;
    img.alt = '';
    icon.append(img);
  }

  const text = document.createElement('div');
  text.className = 'c-menu_item__label';
  text.textContent = label;

  button.append(icon, text);
  li.append(button);

  button.addEventListener('mouseenter', () => {
    li.closest('[role="menu"]')
      ?.querySelectorAll('.c-menu_item__button--highlighted')
      .forEach((el) => el.classList.remove('c-menu_item__button--highlighted'));
    button.classList.add('c-menu_item__button--highlighted');
  });
  button.addEventListener('mouseleave', () =>
    button.classList.remove('c-menu_item__button--highlighted'),
  );
  button.addEventListener('click', (event) => {
    event.preventDefault();
    event.stopPropagation();
    pressEscape(button);
    onClick();
  });

  return li;
};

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
  return prev?.classList.contains(SEPARATOR_CLASS) ? prev : anchorLi;
};

const makeSeparator = (): HTMLElement => {
  const li = document.createElement('div');
  li.className = `${SEPARATOR_CLASS} ${ITEM_CLASS}`;
  const hr = document.createElement('hr');
  hr.className = 'c-menu_separator__separator';
  li.append(hr);
  return li;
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
      makeSeparator(),
      makeMenuItem({
        label: current ? 'Change channel icon…' : 'Set channel icon…',
        qa: 'sci_set_icon',
        iconSrc: current?.src,
        onClick: () => openPicker(channel),
      }),
    ];
    if (current) {
      nodes.push(
        makeMenuItem({
          label: 'Remove channel icon',
          qa: 'sci_remove_icon',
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
