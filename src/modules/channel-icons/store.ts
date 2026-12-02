import { createLogger } from '../../core/log';

/** Same key as the original single-file script, so icons set before keep working. */
const STORAGE_KEY = 'slack-channel-icons:v1';

const log = createLogger('channel-icons');

export interface ChannelIcon {
  /** Emoji short name, e.g. `rocket`. */
  emoji: string;
  /** Emoji image URL taken from Slack's picker. */
  src: string;
  /** Channel name, used to match the channel header (it has no channel id). */
  name?: string;
}

export interface Channel {
  id: string;
  type: string | null;
  name: string;
  row: Element;
}

export interface Emoji {
  name: string;
  src: string;
}

type Icons = Record<string, ChannelIcon>;

const load = (): Icons => {
  try {
    return JSON.parse(localStorage.getItem(STORAGE_KEY) ?? 'null') ?? {};
  } catch {
    return {};
  }
};

/** Channel icons kept in localStorage and synced between Slack windows. */
export const createIconStore = () => {
  let icons = load();
  const listeners = new Set<() => void>();
  const emit = () => listeners.forEach((listener) => listener());

  const save = () => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(icons));
    } catch (error) {
      log.warn('cannot save', error);
    }
    emit();
  };

  window.addEventListener('storage', (event) => {
    if (event.key !== STORAGE_KEY) {
      return;
    }
    icons = load();
    emit();
  });

  return {
    get: (channelId: string): ChannelIcon | undefined => icons[channelId],
    all: (): Icons => ({ ...icons }),
    set(channel: Pick<Channel, 'id' | 'name'>, emoji: Emoji) {
      icons[channel.id] = { emoji: emoji.name, src: emoji.src, name: channel.name };
      save();
    },
    /** Keeps the stored name in sync with channel renames. */
    rename(channelId: string, name: string) {
      const icon = icons[channelId];
      if (!icon || !name || icon.name === name) {
        return;
      }
      icon.name = name;
      save();
    },
    remove(channelId: string) {
      delete icons[channelId];
      save();
    },
    clear() {
      icons = {};
      save();
    },
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
};

export type IconStore = ReturnType<typeof createIconStore>;
