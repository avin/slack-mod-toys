import { pressEscape } from './dom';

export interface MenuItemProps {
  label: string;
  /** `data-qa` of the button; the wrapper gets `<qa>-wrapper`, like Slack's own items. */
  qa: string;
  /** Marks our items (to find them again) and prefixes the icon class: `<className>__icon`. */
  className: string;
  iconSrc?: string;
  /** Slack's compact item style, used by the message actions menu. */
  compact?: boolean;
  onClick: () => void;
}

/** Builds an item with the same markup and behaviour as the items of Slack's own menus. */
export const makeMenuItem = ({
  label,
  qa,
  className,
  iconSrc,
  compact,
  onClick,
}: MenuItemProps): HTMLElement => {
  const li = document.createElement('div');
  li.className = `c-menu_item__li ${className}`;
  li.setAttribute('data-qa', `${qa}-wrapper`);

  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'c-button-unstyled c-menu_item__button';
  if (compact) {
    button.classList.add('c-menu_item--compact');
  }
  button.setAttribute('role', 'menuitem');
  button.setAttribute('tabindex', '-1');
  button.setAttribute('data-qa', qa);

  const icon = document.createElement('div');
  icon.className = `c-menu_item__icon ${className}__icon`;
  icon.setAttribute('role', 'presentation');
  if (iconSrc) {
    const img = document.createElement('img');
    img.src = iconSrc;
    img.alt = '';
    icon.append(img);
  }

  const text = document.createElement('div');
  text.className = 'c-menu_item__label';
  text.textContent = label;

  button.append(icon, text);
  li.append(button);

  button.addEventListener('mouseenter', () => {
    li.closest('[role="menu"]')
      ?.querySelectorAll('.c-menu_item__button--highlighted')
      .forEach((el) => el.classList.remove('c-menu_item__button--highlighted'));
    button.classList.add('c-menu_item__button--highlighted');
  });
  button.addEventListener('mouseleave', () =>
    button.classList.remove('c-menu_item__button--highlighted'),
  );
  button.addEventListener('click', (event) => {
    event.preventDefault();
    event.stopPropagation();
    pressEscape(button);
    onClick();
  });

  return li;
};

export const MENU_SEPARATOR_CLASS = 'c-menu_separator__li';

export const makeMenuSeparator = (className: string): HTMLElement => {
  const li = document.createElement('div');
  li.className = `${MENU_SEPARATOR_CLASS} ${className}`;
  const hr = document.createElement('hr');
  hr.className = 'c-menu_separator__separator';
  li.append(hr);
  return li;
};
