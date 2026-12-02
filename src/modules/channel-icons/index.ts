/*
 * Channel icons.
 *
 * Right-click a channel in the sidebar -> "Set channel icon…" opens Slack's own
 * emoji picker; the chosen emoji replaces the "#" / lock icon of that channel in
 * the sidebar and in the channel header. Icons are stored in localStorage.
 *
 * Debug from DevTools: window.slackChannelIcons.list() / .clear()
 */
import { defineModule } from '../../core/module';
import { installContextMenu } from './menu';
import { createIconPicker } from './picker';
import { mountIconStyles } from './render';
import { createIconStore } from './store';
import type { IconStore } from './store';
import './style.css';

declare global {
  interface Window {
    slackChannelIcons?: {
      list: IconStore['all'];
      clear: IconStore['clear'];
      remove: IconStore['remove'];
    };
  }
}

export default defineModule({
  title: 'Channel icons',
  setup() {
    const store = createIconStore();
    mountIconStyles(store);
    const picker = createIconPicker(store);
    installContextMenu(store, picker.open);

    window.slackChannelIcons = { list: store.all, clear: store.clear, remove: store.remove };
  },
});
