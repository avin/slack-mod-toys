import { cssString } from '../../core/dom';
import type { ChannelIcon, IconStore } from './store';

const STYLE_ID = 'slack-channel-icons-dynamic';

const rulesFor = (channelId: string, icon: ChannelIcon): string[] => {
  const url = `url(${cssString(icon.src)})`;
  const row = `[data-qa-channel-sidebar-channel-id=${cssString(channelId)}] .p-channel_sidebar__channel_icon_prefix`;
  const rules = [
    `${row} { background-image: ${url} !important; }`,
    `${row} > svg { visibility: hidden !important; }`,
  ];
  if (icon.name) {
    const header = `[data-qa="channel_name_button"][aria-label$=${cssString(`#${icon.name}`)}] .p-view_header__channel_title_icon`;
    rules.push(
      `${header} { background-image: ${url} !important; }`,
      `${header} > svg { visibility: hidden !important; }`,
    );
  }
  return rules;
};

/**
 * Shows icons with a generated stylesheet only: Slack's DOM is never modified,
 * so React re-renders cannot drop them.
 */
export const mountIconStyles = (store: IconStore): void => {
  let styleEl: HTMLStyleElement | null = null;

  const render = () => {
    if (!styleEl?.isConnected) {
      styleEl = document.createElement('style');
      styleEl.id = STYLE_ID;
      (document.head ?? document.documentElement).append(styleEl);
    }
    styleEl.textContent = Object.entries(store.all())
      .filter(([, icon]) => icon?.src)
      .flatMap(([id, icon]) => rulesFor(id, icon))
      .join('\n');
  };

  store.subscribe(render);
  render();
};
