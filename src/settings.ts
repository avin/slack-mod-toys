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
  'llm-corrector': {
    enabled: true,
    // The local slack-llm-corrector server (c:\_\slack-llm-corrector).
    serverUrl: 'http://127.0.0.1:8787',
    // Slack API methods whose message blocks are corrected: chat.postMessage, files.share (a
    // message with attached files), chat.update (editing a message).
    methods: ['chat.postMessage', 'files.share', 'chat.update'],
    // After this long without an answer the message goes out as written.
    timeoutMs: 15000,
    // "! text" is sent as "text" without correction; '' turns this off.
    skipPrefix: '!',
  },
  'middle-click': {
    enabled: true,
  },
  'quote-selection': {
    enabled: true,
    // First button above selected message text: the quote on its own.
    buttonLabel: 'Цитировать',
    // Second button (an arrow): the quote under this link to the original message, "Ранее
    // писали:"; also the button's tooltip. '' leaves the button out.
    label: 'Ранее писали',
    // Third button: the quote under "@Author ранее писал:"; '' leaves the button out.
    mentionButtonLabel: '@',
    // Text of the link after the author's mention.
    mentionLabel: 'ранее писал',
  },
  'user-avatars': {
    enabled: true,
  },
};
