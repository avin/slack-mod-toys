/*
 * Middle click = Ctrl+click.
 *
 * A middle click on a clickable element (sidebar channel, link, user name, …) is
 * replayed as a Ctrl+click (Cmd+click on macOS) on the same element, so it opens
 * in a new window the same way.
 */
import { closestFromEvent } from '../../core/dom';
import { defineModule } from '../../core/module';

const MIDDLE_BUTTON = 1;

/** Elements whose middle click becomes a Ctrl+click; elsewhere it keeps its default. */
const CLICKABLE_SELECTOR = [
  'a[href]',
  'button',
  '[role="button"]',
  '[role="link"]',
  '[role="treeitem"]',
  '[role="menuitem"]',
  '[role="option"]',
  '[role="tab"]',
].join(', ');

const isMac = navigator.userAgent.includes('Mac');

const isMiddleClickOnClickable = (event: MouseEvent): boolean =>
  event.button === MIDDLE_BUTTON && closestFromEvent(event, CLICKABLE_SELECTOR) !== null;

const replayAsModifiedClick = (event: MouseEvent, target: Element) => {
  target.dispatchEvent(
    new MouseEvent('click', {
      bubbles: true,
      cancelable: true,
      composed: true,
      view: window,
      detail: 1,
      screenX: event.screenX,
      screenY: event.screenY,
      clientX: event.clientX,
      clientY: event.clientY,
      button: 0,
      buttons: 0,
      ctrlKey: !isMac || event.ctrlKey,
      metaKey: isMac || event.metaKey,
      shiftKey: event.shiftKey,
      altKey: event.altKey,
    }),
  );
};

export default defineModule({
  title: 'Middle click as Ctrl+click',
  setup() {
    // Prevent the autoscroll cursor that a middle mousedown would start.
    window.addEventListener(
      'mousedown',
      (event) => {
        if (isMiddleClickOnClickable(event)) {
          event.preventDefault();
        }
      },
      true,
    );

    // auxclick fires after a full middle press + release on the same element.
    window.addEventListener(
      'auxclick',
      (event) => {
        if (!isMiddleClickOnClickable(event) || !(event.target instanceof Element)) {
          return;
        }
        // Stop the browser's own middle-click action (e.g. opening a link) to avoid doubles.
        event.preventDefault();
        event.stopImmediatePropagation();
        replayAsModifiedClick(event, event.target);
      },
      true,
    );
  },
});
