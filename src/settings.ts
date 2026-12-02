/*
 * Module switches. Every module is always in the bundle; `enabled` decides
 * whether it runs. This object is the first thing in the built script.js,
 * so it can also be flipped there by hand (until the next build).
 *
 * Keep this file free of runtime imports (types only), or it stops being first.
 */
import type { Settings } from './modules';

export const settings: Settings = {
  'channel-icons': {
    enabled: true,
  },
  'copy-as-markdown': {
    enabled: true,
    header: 'author-time',
    emoji: 'unicode',
    // Ctrl+C on selected message text copies Markdown; set to false if it misbehaves.
    selectionCopy: true,
  },
  'middle-click': {
    enabled: true,
  },
};
