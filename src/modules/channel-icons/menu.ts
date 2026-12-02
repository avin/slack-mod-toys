import { pressEscape, waitFor } from '../../core/dom';
import type { Channel, IconStore } from './store';

const ROW_SELECTOR = '[data-qa-channel-sidebar-channel-id]';
const MENU_SELECTOR = '[data-qa="menu_items"][role="menu"]';
const ITEM_CLASS = 'sci-menu-item';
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

const makeSeparator = (): HTMLElement => {
  const li = document.createElement('div');
  li.className = `c-menu_separator__li ${ITEM_CLASS}`;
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
    if (menu.querySelector(`.${ITEM_CLASS}`)) return;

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

    // Place right before the "Open in split view" / "Leave" group, or at the end.
    const anchorItem = menu.querySelector(
      '[data-qa="channel_ctx_open_split"], [data-qa="channel_ctx_menu_leave"]',
    );
    const anchorLi = anchorItem
      ? [...menu.children].find((child) => child.contains(anchorItem))
      : undefined;
    const before = anchorLi?.previousElementSibling?.classList.contains('c-menu_separator__li')
      ? anchorLi.previousElementSibling
      : anchorLi;

    for (const node of nodes) {
      if (before) menu.insertBefore(node, before);
      else menu.append(node);
    }
  };

  window.addEventListener(
    'contextmenu',
    async (event) => {
      const row = event.target instanceof Element ? event.target.closest(ROW_SELECTOR) : null;
      if (!row) return;
      const channel = channelFromRow(row);
      if (!channel.id || (channel.type && UNSUPPORTED_TYPES.has(channel.type))) return;

      store.rename(channel.id, channel.name);

      const menu = await waitFor(
        () =>
          [...document.querySelectorAll(MENU_SELECTOR)].find((m) =>
            m.querySelector('[data-qa^="channel_ctx_"]'),
          ),
        1500,
      );
      if (menu) injectMenu(menu, channel);
    },
    true,
  );
};
