const TOAST_CLASS = 'scm-toast';
const TOAST_VISIBLE_CLASS = 'scm-toast--visible';
const TOAST_MS = 2000;

let toast: HTMLElement | null = null;
let toastTimer: ReturnType<typeof setTimeout> | undefined;

/** A short note at the bottom of the window. */
export const showToast = (text: string): void => {
  if (!toast?.isConnected) {
    toast = document.createElement('div');
    toast.className = TOAST_CLASS;
    toast.setAttribute('role', 'status');
    document.body.append(toast);
  }
  toast.textContent = text;
  toast.classList.add(TOAST_VISIBLE_CLASS);
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toast?.classList.remove(TOAST_VISIBLE_CLASS), TOAST_MS);
};

export const writeClipboard = async (text: string): Promise<boolean> => {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    // The async clipboard API refuses without focus; the old way still works then.
    const area = document.createElement('textarea');
    area.value = text;
    area.style.position = 'fixed';
    area.style.opacity = '0';
    document.body.append(area);
    area.select();
    const ok = document.execCommand('copy');
    area.remove();
    return ok;
  }
};
