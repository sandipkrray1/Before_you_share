import { useCallback, useEffect, useId, useRef, useState, type KeyboardEvent as ReactKeyboardEvent } from 'react';
import { BUTTON_GROUPS, DEMO_VIDEOS, type HelpTarget } from '../help/helpContent';

interface MenuLeaf {
  kind: 'item';
  id: string;
  label: string;
  target: HelpTarget;
}
interface MenuSub {
  kind: 'sub';
  id: string;
  label: string;
  children: MenuLeaf[];
}
type MenuEntry = MenuLeaf | MenuSub;

export const HELP_MENU: MenuEntry[] = [
  { kind: 'item', id: 'start', label: 'Getting started', target: { topic: 'start' } },
  {
    kind: 'sub',
    id: 'buttons',
    label: 'Buttons and features',
    children: [
      { kind: 'item', id: 'buttons-all', label: 'All buttons', target: { topic: 'buttons' } },
      ...BUTTON_GROUPS.map<MenuLeaf>((g) => ({
        kind: 'item',
        id: `buttons-${g.id}`,
        label: g.title,
        target: { topic: 'buttons', anchor: g.id },
      })),
    ],
  },
  { kind: 'item', id: 'manual', label: 'How to do manual selection', target: { topic: 'manual' } },
  { kind: 'item', id: 'navigate', label: 'Finding a particular cover', target: { topic: 'navigate' } },
  { kind: 'item', id: 'shortcuts', label: 'Keyboard shortcuts', target: { topic: 'shortcuts' } },
  {
    kind: 'sub',
    id: 'demos',
    label: 'Demo video',
    children: DEMO_VIDEOS.map<MenuLeaf>((d) => ({
      kind: 'item',
      id: `demo-${d.id}`,
      label: d.title,
      target: { topic: 'demos', anchor: d.id },
    })),
  },
  { kind: 'item', id: 'privacy', label: 'Privacy', target: { topic: 'privacy' } },
  { kind: 'item', id: 'about', label: 'About Before You Share', target: { topic: 'about' } },
];

interface Props {
  onOpen: (target: HelpTarget) => void;
  disabled?: boolean;
}

/** Items of one menu level (not those of nested submenus). */
function itemsOf(menu: HTMLElement | null): HTMLElement[] {
  if (!menu) return [];
  return [...menu.querySelectorAll<HTMLElement>(':scope > li > [role="menuitem"]')];
}

/**
 * "Help" menu button following the WAI-ARIA menu button pattern, with two
 * nested submenus ("Buttons and features" and "Demo video").
 */
export function HelpMenu({ onOpen, disabled }: Props) {
  const [open, setOpen] = useState(false);
  const [openSub, setOpenSub] = useState<string | null>(null);
  const rootRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLUListElement>(null);
  const pendingFocus = useRef<'first' | 'last' | { sub: string } | null>(null);
  const menuId = useId();

  const close = useCallback((returnFocus: boolean) => {
    setOpen(false);
    setOpenSub(null);
    if (returnFocus) buttonRef.current?.focus();
  }, []);

  // Move focus once the menu (or a submenu) has rendered.
  useEffect(() => {
    const want = pendingFocus.current;
    if (!open || !want) return;
    pendingFocus.current = null;
    if (want === 'first' || want === 'last') {
      const items = itemsOf(menuRef.current);
      (want === 'first' ? items[0] : items[items.length - 1])?.focus();
    } else {
      const sub = rootRef.current?.querySelector<HTMLElement>(`[data-submenu="${want.sub}"]`);
      itemsOf(sub ?? null)[0]?.focus();
    }
  });

  // Close when clicking or focusing outside.
  useEffect(() => {
    if (!open) return;
    const onDown = (e: Event) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) close(false);
    };
    document.addEventListener('pointerdown', onDown);
    document.addEventListener('focusin', onDown);
    return () => {
      document.removeEventListener('pointerdown', onDown);
      document.removeEventListener('focusin', onDown);
    };
  }, [open, close]);

  const choose = (target: HelpTarget) => {
    // Focus returns to the Help button, so closing the Help window lands there too.
    close(true);
    onOpen(target);
  };

  const openMenu = (focus: 'first' | 'last') => {
    pendingFocus.current = focus;
    setOpen(true);
  };

  const onButtonKeyDown = (e: ReactKeyboardEvent<HTMLButtonElement>) => {
    if (e.key === 'ArrowDown' || e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      openMenu('first');
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      openMenu('last');
    }
  };

  const openSubmenu = (id: string, focusFirst: boolean) => {
    if (focusFirst) pendingFocus.current = { sub: id };
    setOpenSub(id);
  };

  const onMenuKeyDown = (e: ReactKeyboardEvent<HTMLUListElement>, level: 'top' | string) => {
    const menu = e.currentTarget;
    const items = itemsOf(menu);
    const index = items.indexOf(document.activeElement as HTMLElement);
    const focusAt = (i: number) => items[(i + items.length) % items.length]?.focus();
    const active = document.activeElement as HTMLElement | null;
    switch (e.key) {
      case 'ArrowDown':
        focusAt(index + 1);
        break;
      case 'ArrowUp':
        focusAt(index - 1);
        break;
      case 'Home':
        focusAt(0);
        break;
      case 'End':
        focusAt(items.length - 1);
        break;
      case 'ArrowRight': {
        const sub = active?.dataset.opensSub;
        if (level === 'top' && sub) openSubmenu(sub, true);
        else e.stopPropagation();
        break;
      }
      case 'ArrowLeft':
        if (level !== 'top') {
          setOpenSub(null);
          rootRef.current?.querySelector<HTMLElement>(`[data-opens-sub="${level}"]`)?.focus();
        }
        break;
      case 'Escape':
        if (level !== 'top') {
          setOpenSub(null);
          rootRef.current?.querySelector<HTMLElement>(`[data-opens-sub="${level}"]`)?.focus();
        } else {
          close(true);
        }
        break;
      case 'Tab':
        close(false);
        return; // let focus move on naturally
      default:
        return;
    }
    e.preventDefault();
    e.stopPropagation();
  };

  return (
    <div className="help-menu" ref={rootRef}>
      <button
        ref={buttonRef}
        type="button"
        className="btn help-menu__button"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? menuId : undefined}
        onClick={() => (open ? close(false) : openMenu('first'))}
        onKeyDown={onButtonKeyDown}
        disabled={disabled}
        data-testid="help-button"
      >
        <span aria-hidden="true" className="help-menu__icon">
          ?
        </span>
        Help
      </button>
      {open && (
        <ul
          ref={menuRef}
          id={menuId}
          className="menu"
          role="menu"
          aria-label="Help"
          data-testid="help-menu"
          onKeyDown={(e) => onMenuKeyDown(e, 'top')}
        >
          {HELP_MENU.map((entry) =>
            entry.kind === 'item' ? (
              <li role="none" key={entry.id}>
                <button
                  type="button"
                  role="menuitem"
                  tabIndex={-1}
                  className="menu__item"
                  onClick={() => choose(entry.target)}
                  onPointerEnter={() => setOpenSub(null)}
                  data-menu-id={entry.id}
                >
                  {entry.label}
                </button>
              </li>
            ) : (
              <li role="none" key={entry.id} className="menu__has-sub">
                <button
                  type="button"
                  role="menuitem"
                  tabIndex={-1}
                  className="menu__item menu__item--sub"
                  aria-haspopup="menu"
                  aria-expanded={openSub === entry.id}
                  data-opens-sub={entry.id}
                  data-menu-id={entry.id}
                  onClick={() => (openSub === entry.id ? setOpenSub(null) : openSubmenu(entry.id, true))}
                  onPointerEnter={(e) => {
                    if (e.pointerType === 'mouse') openSubmenu(entry.id, false);
                  }}
                >
                  <span>{entry.label}</span>
                  <span aria-hidden="true" className="menu__chevron">
                    ›
                  </span>
                </button>
                {openSub === entry.id && (
                  <ul
                    className="menu menu--sub"
                    role="menu"
                    aria-label={entry.label}
                    data-submenu={entry.id}
                    data-testid={`help-submenu-${entry.id}`}
                    onKeyDown={(e) => onMenuKeyDown(e, entry.id)}
                  >
                    {entry.children.map((child) => (
                      <li role="none" key={child.id}>
                        <button
                          type="button"
                          role="menuitem"
                          tabIndex={-1}
                          className="menu__item"
                          onClick={() => choose(child.target)}
                          data-menu-id={child.id}
                        >
                          {child.target.topic === 'demos' && (
                            <span aria-hidden="true" className="menu__play">
                              ▶
                            </span>
                          )}
                          {child.label}
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </li>
            ),
          )}
        </ul>
      )}
    </div>
  );
}
