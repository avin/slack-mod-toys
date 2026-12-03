import { waitFor } from '../../core/dom';
import { makeMenuItem, makeMenuSeparator } from '../../core/menu';
import { createLogger } from '../../core/log';
import { chooseImageFile, toAvatarDataUrl } from './image';
import { AVATAR_HOST } from './render';
import type { AvatarStore } from './store';

const MENU_SELECTOR = '[data-qa="menu_items"][role="menu"]';
/** The sender name above a message. */
const SENDER_SELECTOR = '[data-message-sender]';
/** Avatar wrappers: messages, hover cards, activity, the top bar. */
const AVATAR_SELECTOR = '.c-avatar';
const DM_ROW_SELECTOR = '[data-qa-channel-sidebar-channel-type="im"]';
/** "Copy display name: @Name" in Slack's user menu. */
const DISPLAY_NAME_ITEM_SELECTOR = '[data-qa="copy_display_name"]';
const ITEM_CLASS = 'sua-menu-item';
const MENU_TIMEOUT_MS = 1500;
/** `T…-U…-<hash>-<size>`; enterprise grid user ids start with W. */
const USER_ID_IN_URL = /^[A-Z0-9]+-([UW][A-Z0-9]+)-/;

const log = createLogger('user-avatars');

const userIdFromImage = (img: HTMLImageElement | null | undefined): string | null =>
  img?.src.startsWith(AVATAR_HOST)
    ? (USER_ID_IN_URL.exec(img.src.slice(AVATAR_HOST.length))?.[1] ?? null)
    : null;

/** The user whose avatar, name or DM row was right-clicked. */
const userIdFromTarget = (target: Element): string | null => {
  const sender = target.closest(SENDER_SELECTOR)?.getAttribute('data-message-sender');
  if (sender) {
    return sender;
  }
  const holder = target.closest(AVATAR_SELECTOR) ?? target.closest(DM_ROW_SELECTOR);
  return userIdFromImage(holder?.querySelector('img'));
};

const displayName = (menu: Element): string | undefined =>
  menu
    .querySelector(DISPLAY_NAME_ITEM_SELECTOR)
    ?.textContent?.split('@')
    .slice(1)
    .join('@')
    .trim() || undefined;

/**
 * Adds "Set / Change / Remove custom avatar" to the menu Slack opens on a right click
 * on a user's avatar or name, or on a DM in the sidebar.
 */
export const installContextMenu = (store: AvatarStore): void => {
  const pickAvatar = async (userId: string, name: string | undefined) => {
    const file = await chooseImageFile();
    if (!file) {
      return;
    }
    try {
      const src = await toAvatarDataUrl(file);
      if (!store.set(userId, { src, name })) {
        alert('Custom avatars: could not save the avatar (localStorage is full?).');
      }
    } catch (error) {
      log.warn('cannot read image', error);
      alert('Custom avatars: could not read this file as an image.');
    }
  };

  const inject = (menu: Element, userId: string) => {
    if (menu.querySelector(`.${ITEM_CLASS}`)) {
      return;
    }
    const name = displayName(menu);
    const current = store.get(userId);
    const nodes = [
      makeMenuSeparator(ITEM_CLASS),
      makeMenuItem({
        label: current ? 'Change custom avatar…' : 'Set custom avatar…',
        qa: 'sua_set_avatar',
        className: ITEM_CLASS,
        iconSrc: current?.src,
        onClick: () => void pickAvatar(userId, name ?? current?.name),
      }),
    ];
    if (current) {
      nodes.push(
        makeMenuItem({
          label: 'Remove custom avatar',
          qa: 'sua_remove_avatar',
          className: ITEM_CLASS,
          onClick: () => store.remove(userId),
        }),
      );
    }
    menu.append(...nodes);
  };

  /** Bumped on every right click: a menu belongs only to the latest one. */
  let lastClick = 0;

  window.addEventListener(
    'contextmenu',
    async (event) => {
      const click = ++lastClick;
      if (!(event.target instanceof Element)) {
        return;
      }
      const userId = userIdFromTarget(event.target);
      if (!userId) {
        return;
      }
      // This listener runs before Slack opens its menu: any menu open now is not that one.
      const before = new Set(document.querySelectorAll(MENU_SELECTOR));
      const menu = await waitFor(
        () =>
          click === lastClick &&
          [...document.querySelectorAll(MENU_SELECTOR)].find((m) => !before.has(m)),
        MENU_TIMEOUT_MS,
      );
      if (menu && click === lastClick) {
        inject(menu, userId);
      }
    },
    true,
  );
};
