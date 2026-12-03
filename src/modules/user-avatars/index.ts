/*
 * Custom user avatars.
 *
 * Right-click a user's avatar or name (or a DM in the sidebar) -> "Set custom avatar…"
 * asks for an image file; it is cropped to a square, shrunk to a 128×128 JPEG and shown
 * instead of the user's own avatar everywhere, whatever picture they set later.
 * Avatars are stored in localStorage.
 *
 * Debug from DevTools: window.slackUserAvatars.list() / .remove(userId) / .clear()
 */
import { defineModule } from '../../core/module';
import { installContextMenu } from './menu';
import { mountAvatarStyles } from './render';
import { createAvatarStore } from './store';
import type { AvatarStore } from './store';
import './style.css';

declare global {
  interface Window {
    slackUserAvatars?: {
      list: AvatarStore['all'];
      clear: AvatarStore['clear'];
      remove: AvatarStore['remove'];
    };
  }
}

export default defineModule({
  title: 'Custom user avatars',
  setup() {
    const store = createAvatarStore();
    mountAvatarStyles(store);
    installContextMenu(store);

    window.slackUserAvatars = { list: store.all, clear: store.clear, remove: store.remove };
  },
});
