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
  'middle-click': {
    enabled: true,
  },
};
