/*
 * LLM corrector.
 *
 * Patches XMLHttpRequest and fetch. When Slack sends a message (chat.postMessage,
 * files.share for a message with attached files, chat.update for edits), the request is
 * held, the text of its `blocks` goes to the local
 * slack-llm-corrector server, which runs it through an LLM to fix spelling, grammar and
 * punctuation, and the request goes out with the corrected blocks. Mentions, emoji, code
 * and formatting are kept (see markup.ts).
 *
 * Slack shows the message right away with the original text and swaps in the corrected
 * one when the server answers. If the corrector fails (server down, timeout, broken
 * markup), the message goes out as written and a note says so. A message that starts
 * with `skipPrefix` and a space ("! text") goes out as written, without the prefix.
 *
 * Debug from DevTools: window.slackLlmCorrector (enabled, toggle(), last, correct(blocks)).
 */
import { createLogger } from '../../core/log';
import { defineModule } from '../../core/module';
import { addRequestRule, apiMethod, getField, withField } from '../../core/requests';
import { requestCorrection } from './client';
import { hasWords, stripSkipPrefix, toMarkup } from './markup';
import './style.css';

declare global {
  interface Window {
    slackLlmCorrector?: {
      enabled: boolean;
      toggle: () => boolean;
      last: { before: string; after: string; model: string; ms: number } | null;
      correct: (blocks: unknown[]) => Promise<unknown[] | null>;
    };
  }
}

interface Options {
  /** Address of the slack-llm-corrector server. */
  serverUrl: string;
  /** Slack API methods whose `blocks` get corrected. */
  methods: string[];
  /** Give up on the server after this long and send the message as written. */
  timeoutMs: number;
  /**
   * A message starting with this and a space goes out without correction, with the prefix
   * removed: "! text" → "text". An empty string turns it off.
   */
  skipPrefix: string;
}

const STORAGE_KEY = 'smt-llm-corrector-enabled';
const TOAST_CLASS = 'smt-llm-toast';

const log = createLogger('llm-corrector');

const readEnabled = (): boolean => {
  try {
    return localStorage.getItem(STORAGE_KEY) !== 'false';
  } catch {
    return true;
  }
};

let toastTimer: ReturnType<typeof setTimeout> | undefined;

const showToast = (message: string) => {
  let toast = document.querySelector<HTMLElement>(`.${TOAST_CLASS}`);
  if (!toast) {
    toast = document.createElement('div');
    toast.className = TOAST_CLASS;
    document.body.append(toast);
  }
  toast.textContent = message;
  toast.classList.add(`${TOAST_CLASS}--visible`);
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toast.classList.remove(`${TOAST_CLASS}--visible`), 6000);
};

export default defineModule<Options>({
  title: 'LLM corrector',
  setup({ serverUrl, methods, timeoutMs, skipPrefix }) {
    let enabled = readEnabled();

    /** Corrected blocks, or null when there is nothing to correct. Throws on failure. */
    const correctBlocks = async (blocks: unknown[]): Promise<unknown[] | null> => {
      const markup = toMarkup(blocks);
      if (!hasWords(markup.text)) {
        return null;
      }
      const answer = await requestCorrection(
        serverUrl,
        markup.text,
        AbortSignal.timeout(timeoutMs),
      );
      if (answer.text === markup.text) {
        log.info(`nothing to correct (${answer.duration_ms} ms)`);
        return null;
      }
      const corrected = markup.restore(answer.text);
      api.last = {
        before: markup.text,
        after: answer.text,
        model: answer.model,
        ms: answer.duration_ms,
      };
      log.info(`corrected in ${answer.duration_ms} ms by ${answer.model}`, api.last);
      return corrected;
    };

    const api: NonNullable<Window['slackLlmCorrector']> = {
      get enabled() {
        return enabled;
      },
      set enabled(value) {
        enabled = value;
        try {
          localStorage.setItem(STORAGE_KEY, String(value));
        } catch {
          // per-session only then
        }
        log.info(value ? 'on' : 'off');
      },
      toggle: () => (api.enabled = !enabled),
      last: null,
      correct: correctBlocks,
    };
    window.slackLlmCorrector = api;

    addRequestRule({
      match: (url) => enabled && methods.includes(apiMethod(url) ?? ''),
      process: async (body) => {
        const raw = getField(body, 'blocks');
        if (!raw) {
          return null;
        }
        const blocks = JSON.parse(raw) as unknown;
        if (!Array.isArray(blocks)) {
          return null;
        }
        const skipped = stripSkipPrefix(blocks, skipPrefix);
        if (skipped) {
          log.info(`"${skipPrefix}" prefix: sent without correction`);
          return withField(body, 'blocks', JSON.stringify(skipped));
        }
        const corrected = await correctBlocks(blocks);
        return corrected && withField(body, 'blocks', JSON.stringify(corrected));
      },
      onError: (error, url) => {
        const message =
          error instanceof DOMException && error.name === 'TimeoutError'
            ? `no answer in ${Math.round(timeoutMs / 1000)} s`
            : String(error instanceof Error ? error.message : error);
        log.warn(`${url.pathname}: sent without correction:`, message);
        showToast(`LLM corrector: ${message}. Sent as written.`);
      },
    });

    log.info(
      `server ${serverUrl}, methods ${methods.join(', ')}, ${enabled ? 'on' : 'off (slackLlmCorrector.toggle())'}`,
    );
  },
});
