import { addRequestRule, apiMethod, getField, withField } from '../../core/requests';

/** Methods that send a message; the client lists the links to preview in their `unfurl`. */
const SEND_METHODS = new Set([
  'chat.postMessage',
  'chat.update',
  'chat.scheduleMessage',
  'files.share',
]);

/** `<channel>/p<ts>` of a message link, the same for every form Slack writes it in. */
const messageKey = (url: string): string | null =>
  /\/archives\/([^/?#]+)\/(p\d+)/.exec(url)?.slice(1).join('/') ?? null;

/** Message links in `blocks` whose text is one of `labels`: the links above our quotes. */
const quoteLinkKeys = (blocks: unknown, labels: string[]): Set<string> => {
  const keys = new Set<string>();
  const visit = (node: unknown) => {
    if (Array.isArray(node)) {
      node.forEach(visit);
      return;
    }
    if (!node || typeof node !== 'object') {
      return;
    }
    const { type, url, text, elements } = node as Record<string, unknown>;
    if (
      type === 'link' &&
      typeof text === 'string' &&
      labels.includes(text) &&
      typeof url === 'string'
    ) {
      const key = messageKey(url);
      if (key) {
        keys.add(key);
      }
    }
    visit(elements);
  };
  visit(blocks);
  return keys;
};

/**
 * Slack previews a message link with a card of the whole message, which would repeat the
 * quote. The client sends the links to preview in the `unfurl` field: drop the links
 * above quotes (one of `labels` as their text) from it. The preview still shows under
 * the message box until the message is sent.
 */
export const installUnfurlFilter = (labels: string[]): void => {
  if (labels.length === 0) {
    return;
  }
  addRequestRule({
    match: (url) => SEND_METHODS.has(apiMethod(url) ?? ''),
    process: (body) => {
      const unfurl = getField(body, 'unfurl');
      const blocks = getField(body, 'blocks');
      if (!unfurl || !blocks) {
        return null;
      }
      const keys = quoteLinkKeys(JSON.parse(blocks), labels);
      const links = JSON.parse(unfurl) as unknown;
      if (keys.size === 0 || !Array.isArray(links)) {
        return null;
      }
      const kept = links.filter((link: { url?: unknown }) => {
        const key = typeof link?.url === 'string' ? messageKey(link.url) : null;
        return !key || !keys.has(key);
      });
      return kept.length === links.length ? null : withField(body, 'unfurl', JSON.stringify(kept));
    },
  });
};
