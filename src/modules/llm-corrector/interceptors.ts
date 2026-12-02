/*
 * Request interceptors: XMLHttpRequest (what Slack's API client uses) and fetch.
 *
 * A rule matches a request by URL and may replace its body before it leaves. The request
 * waits for the rule: XHR send() returns at once and the real send happens later, fetch
 * resolves later. If a rule throws, the original body goes out unchanged.
 */

export type RequestBody = FormData | URLSearchParams | string;

export interface RequestRule {
  match(url: URL): boolean;
  /** Returns the body to send instead, or null to keep the original. */
  process(body: RequestBody, url: URL): Promise<RequestBody | null>;
}

const toUrl = (value: string | URL): URL | null => {
  try {
    return new URL(value, location.href);
  } catch {
    return null;
  }
};

const isSupportedBody = (body: unknown): body is RequestBody =>
  body instanceof FormData || body instanceof URLSearchParams || typeof body === 'string';

const findRule = (rules: RequestRule[], url: URL | null): RequestRule | null =>
  (url && rules.find((rule) => rule.match(url))) ?? null;

const runRule = async (
  rule: RequestRule,
  body: RequestBody,
  url: URL,
  onError: (error: unknown, url: URL) => void,
): Promise<RequestBody> => {
  try {
    return (await rule.process(body, url)) ?? body;
  } catch (error) {
    onError(error, url);
    return body;
  }
};

export const installXhrInterceptor = (
  rules: RequestRule[],
  onError: (error: unknown, url: URL) => void,
): void => {
  const proto = XMLHttpRequest.prototype;
  const originalOpen = proto.open;
  const originalSend = proto.send;
  const originalAbort = proto.abort;
  const urls = new WeakMap<XMLHttpRequest, URL | null>();
  const aborted = new WeakSet<XMLHttpRequest>();

  proto.open = function open(
    this: XMLHttpRequest,
    method: string,
    url: string | URL,
    ...rest: unknown[]
  ) {
    urls.set(this, toUrl(url));
    aborted.delete(this);
    return (originalOpen as (...args: unknown[]) => void).call(this, method, url, ...rest);
  } as XMLHttpRequest['open'];

  proto.abort = function abort(this: XMLHttpRequest) {
    aborted.add(this);
    return originalAbort.call(this);
  };

  proto.send = function send(
    this: XMLHttpRequest,
    body?: Document | XMLHttpRequestBodyInit | null,
  ) {
    const url = urls.get(this) ?? null;
    const rule = findRule(rules, url);
    if (!rule || !url || !isSupportedBody(body)) {
      return originalSend.call(this, body);
    }
    const sendLater = async () => {
      const finalBody = await runRule(rule, body, url, onError);
      // The caller may have given up on the request while we were busy.
      if (!aborted.has(this) && this.readyState === XMLHttpRequest.OPENED) {
        originalSend.call(this, finalBody);
      }
    };
    void sendLater();
  };
};

export const installFetchInterceptor = (
  rules: RequestRule[],
  onError: (error: unknown, url: URL) => void,
): void => {
  const originalFetch = window.fetch;

  window.fetch = async function fetch(input: RequestInfo | URL, init?: RequestInit) {
    const url = toUrl(input instanceof Request ? input.url : input);
    const rule = findRule(rules, url);
    if (!rule || !url) {
      return originalFetch.call(window, input, init);
    }
    if (init && isSupportedBody(init.body)) {
      const body = await runRule(rule, init.body, url, onError);
      return originalFetch.call(window, input, { ...init, body });
    }
    if (input instanceof Request && !init && input.body) {
      const type = input.headers.get('Content-Type') ?? '';
      const original: RequestBody | null = type.includes('multipart/form-data')
        ? await input.clone().formData()
        : await input.clone().text();
      const body = await runRule(rule, original, url, onError);
      if (body !== original) {
        const headers = new Headers(input.headers);
        if (body instanceof FormData) {
          headers.delete('Content-Type'); // a new multipart boundary is generated
        }
        return originalFetch.call(
          window,
          new Request(input, { method: input.method, body, headers }),
        );
      }
    }
    return originalFetch.call(window, input, init);
  };
};
