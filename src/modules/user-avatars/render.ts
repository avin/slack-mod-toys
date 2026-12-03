import { cssString } from '../../core/dom';
import type { AvatarStore, UserAvatar } from './store';

const STYLE_ID = 'slack-user-avatars-dynamic';

/** User avatars come from `https://ca.slack-edge.com/<team>-<user>-<hash>-<size>`. */
export const AVATAR_HOST = 'https://ca.slack-edge.com/';

const ruleFor = (userId: string, avatar: UserAvatar): string =>
  `img[src^=${cssString(AVATAR_HOST)}][src*=${cssString(`-${userId}-`)}] ` +
  `{ content: url(${cssString(avatar.src)}) !important; }`;

/**
 * Shows avatars with a generated stylesheet only: `content: url()` replaces what an
 * `<img>` draws, so Slack's DOM is never modified and React re-renders cannot drop them.
 * The user id is in every avatar URL and stays when the user changes their picture.
 */
export const mountAvatarStyles = (store: AvatarStore): void => {
  let styleEl: HTMLStyleElement | null = null;

  const render = () => {
    if (!styleEl?.isConnected) {
      styleEl = document.createElement('style');
      styleEl.id = STYLE_ID;
      (document.head ?? document.documentElement).append(styleEl);
    }
    styleEl.textContent = Object.entries(store.all())
      .filter(([, avatar]) => avatar?.src)
      .map(([id, avatar]) => ruleFor(id, avatar))
      .join('\n');
  };

  store.subscribe(render);
  render();
};
