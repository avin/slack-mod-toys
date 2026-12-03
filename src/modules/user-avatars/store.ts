import { createLogger } from '../../core/log';

const STORAGE_KEY = 'slack-user-avatars:v1';

const log = createLogger('user-avatars');

export interface UserAvatar {
  /** The picture as a `data:image/jpeg` URL. */
  src: string;
  /** Display name at the time the avatar was set, for debugging only. */
  name?: string;
}

type Avatars = Record<string, UserAvatar>;

const load = (): Avatars => {
  try {
    return JSON.parse(localStorage.getItem(STORAGE_KEY) ?? 'null') ?? {};
  } catch {
    return {};
  }
};

/** Custom avatars by user id, kept in localStorage and synced between Slack windows. */
export const createAvatarStore = () => {
  let avatars = load();
  const listeners = new Set<() => void>();
  const emit = () => listeners.forEach((listener) => listener());

  const save = (): boolean => {
    let saved = true;
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(avatars));
    } catch (error) {
      log.warn('cannot save', error);
      saved = false;
    }
    emit();
    return saved;
  };

  window.addEventListener('storage', (event) => {
    if (event.key !== STORAGE_KEY) {
      return;
    }
    avatars = load();
    emit();
  });

  return {
    get: (userId: string): UserAvatar | undefined => avatars[userId],
    all: (): Avatars => ({ ...avatars }),
    /** Returns false when localStorage refused the write (the avatar still shows until reload). */
    set(userId: string, avatar: UserAvatar): boolean {
      avatars[userId] = avatar;
      return save();
    },
    remove(userId: string) {
      delete avatars[userId];
      save();
    },
    clear() {
      avatars = {};
      save();
    },
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
};

export type AvatarStore = ReturnType<typeof createAvatarStore>;
