export const isVisible = (el: Element): boolean => {
  const r = el.getBoundingClientRect();
  return r.width > 0 && r.height > 0;
};

/** Polls `fn` every animation frame until it returns something truthy or the timeout passes. */
export const waitFor = <T>(
  fn: () => T | null | undefined | false,
  timeout = 2000,
): Promise<T | null> =>
  new Promise((resolve) => {
    const start = performance.now();
    const tick = () => {
      const result = fn();
      if (result) {
        return resolve(result);
      }
      if (performance.now() - start > timeout) {
        return resolve(null);
      }
      requestAnimationFrame(tick);
    };
    tick();
  });

/** `closest()` from the event target, or null when the target is not an element. */
export const closestFromEvent = <E extends Element = HTMLElement>(
  event: Event,
  selector: string,
): E | null => (event.target instanceof Element ? event.target.closest<E>(selector) : null);

export const pressEscape = (target?: Element | null): void => {
  const el = target ?? document.activeElement ?? document.body;
  const init: KeyboardEventInit = {
    key: 'Escape',
    code: 'Escape',
    keyCode: 27,
    which: 27,
    bubbles: true,
    cancelable: true,
  };
  el.dispatchEvent(new KeyboardEvent('keydown', init));
  el.dispatchEvent(new KeyboardEvent('keyup', init));
};

export const onReady = (fn: () => void): void => {
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', fn, { once: true });
  } else {
    fn();
  }
};

/** Quotes a value for use inside CSS (selectors, `url()`). */
export const cssString = (value: unknown): string => JSON.stringify(String(value));
