/*
 * Shared request interceptor: XMLHttpRequest (what Slack's API client uses) and fetch.
 *
 * Modules add rules with `addRequestRule`; the patches are installed with the first rule.
 * A rule matches a request by URL and may replace its body before it leaves. Every
 * matching rule runs, in the order they were added, each on the body the previous one
 * returned. The request waits for them: XHR send() returns at once and the real send
 * happens later, fetch resolves later. A rule that throws leaves the body as it was.
 */

export type RequestBody = FormData | URLSearchParams | string;

export interface RequestRule {
  match(url: URL): boolean;
  /** Returns the body to send instead, or null to keep it. */
  process(body: RequestBody, url: URL): Promise<RequestBody | null> | RequestBody | null;
  /** Called when `process` throws; the body goes on unchanged. */
  onError?(error: unknown, url: URL): void;
}

/** The Slack API method of a request URL (`chat.postMessage`), or null for other URLs. */
export const apiMethod = (url: URL): string | null =>
  /\/api\/([\w.]+)$/.exec(url.pathname)?.[1] ?? null;

export const getField = (body: RequestBody, name: string): string | null => {
  if (typeof body === 'string') {
    return new URLSearchParams(body).get(name);
  }
  const value = body.get(name);
  return typeof value === 'string' ? value : null;
};

/** A copy of the body with one field replaced, in the same form as the original. */
export const withField = (body: RequestBody, name: string, value: string): RequestBody => {
  if (typeof body === 'string') {
    const params = new URLSearchParams(body);
    params.set(name, value);
    return params.toString();
  }
  if (body instanceof URLSearchParams) {
    const params = new URLSearchParams(body);
    params.set(name, value);
    return params;
  }
  const form = new FormData();
  for (const [key, entry] of body.entries()) {
    form.append(key, key === name ? value : entry);
  }
  return form;
};

const rules: RequestRule[] = [];
let installed = false;

export const addRequestRule = (rule: RequestRule): void => {
  rules.push(rule);
  if (!installed) {
    installed = true;
    installXhrInterceptor();
    installFetchInterceptor();
  }
};

const toUrl = (value: string | URL): URL | null => {
  try {
    return new URL(value, location.href);
  } catch {
    return null;
  }
};

const isSupportedBody = (body: unknown): body is RequestBody =>
  body instanceof FormData || body instanceof URLSearchParams || typeof body === 'string';

const matchingRules = (url: URL | null): RequestRule[] =>
  url ? rules.filter((rule) => rule.match(url)) : [];

const runRules = async (
  matched: RequestRule[],
  body: RequestBody,
  url: URL,
): Promise<RequestBody> => {
  let current = body;
  for (const rule of matched) {
    try {
      // One after another on purpose: each rule works on the body the previous one returned.
      // oxlint-disable-next-line no-await-in-loop
      current = (await rule.process(current, url)) ?? current;
    } catch (error) {
      rule.onError?.(error, url);
    }
  }
  return current;
};

const installXhrInterceptor = (): void => {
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
    const matched = matchingRules(url);
    if (matched.length === 0 || !url || !isSupportedBody(body)) {
      return originalSend.call(this, body);
    }
    const sendLater = async () => {
      const finalBody = await runRules(matched, body, url);
      // The caller may have given up on the request while we were busy.
      if (!aborted.has(this) && this.readyState === XMLHttpRequest.OPENED) {
        originalSend.call(this, finalBody);
      }
    };
    void sendLater();
  };
};

const installFetchInterceptor = (): void => {
  const originalFetch = window.fetch;

  window.fetch = async function fetch(input: RequestInfo | URL, init?: RequestInit) {
    const url = toUrl(input instanceof Request ? input.url : input);
    const matched = matchingRules(url);
    if (matched.length === 0 || !url) {
      return originalFetch.call(window, input, init);
    }
    if (init && isSupportedBody(init.body)) {
      const body = await runRules(matched, init.body, url);
      return originalFetch.call(window, input, { ...init, body });
    }
    if (input instanceof Request && !init && input.body) {
      const type = input.headers.get('Content-Type') ?? '';
      const original: RequestBody = type.includes('multipart/form-data')
        ? await input.clone().formData()
        : await input.clone().text();
      const body = await runRules(matched, original, url);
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
