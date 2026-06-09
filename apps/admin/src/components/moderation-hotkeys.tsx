'use client';

import { useCallback, useEffect, useRef, useState } from 'react';

type ModerationHotkeyAction = 'ban' | 'hide' | 'publish' | 'reject';

type BrowserElement = {
  classList: {
    toggle: (token: string, force?: boolean) => boolean;
  };
  click?: () => void;
  closest: (selectors: string) => BrowserElement | null;
  getAttribute: (qualifiedName: string) => string | null;
  hidden?: boolean;
  isContentEditable?: boolean;
  open?: boolean;
  querySelector: (selectors: string) => BrowserElement | null;
  removeAttribute: (qualifiedName: string) => void;
  requestSubmit?: () => void;
  scrollIntoView: (options?: {
    behavior?: 'smooth';
    block?: 'nearest';
  }) => void;
  setAttribute: (qualifiedName: string, value: string) => void;
};

type BrowserDocument = {
  activeElement: BrowserElement | null;
  addEventListener: (
    type: 'keydown',
    listener: (event: ModerationKeyboardEvent) => void,
  ) => void;
  body: BrowserElement;
  querySelector: (selectors: string) => BrowserElement | null;
  querySelectorAll: (selectors: string) => BrowserElement[];
  removeEventListener: (
    type: 'keydown',
    listener: (event: ModerationKeyboardEvent) => void,
  ) => void;
};

type BrowserRuntime = {
  confirm: (message: string) => boolean;
  document: BrowserDocument;
  MutationObserver: new (callback: () => void) => {
    disconnect: () => void;
    observe: (
      target: BrowserElement,
      options: { childList: boolean; subtree: boolean },
    ) => void;
  };
};

type ModerationKeyboardEvent = {
  altKey: boolean;
  ctrlKey: boolean;
  defaultPrevented: boolean;
  key: string;
  metaKey: boolean;
  preventDefault: () => void;
  repeat: boolean;
};

const cardSelector = '[data-moderation-card]';
const queueSelector = '[data-moderation-queue]';
const selectedCardClassName = 'moderationCard--selected';

export function ModerationHotkeys() {
  const [isHelpOpen, setIsHelpOpen] = useState(false);
  const selectedIndexRef = useRef(0);

  const readCards = useCallback(
    () =>
      Array.from(getBrowserRuntime().document.querySelectorAll(cardSelector)),
    [],
  );

  const selectCard = useCallback(
    (nextIndex: number, options: { scroll: boolean }) => {
      const cards = readCards();

      if (cards.length === 0) {
        selectedIndexRef.current = 0;
        return;
      }

      const selectedIndex = Math.min(Math.max(nextIndex, 0), cards.length - 1);
      selectedIndexRef.current = selectedIndex;

      cards.forEach((card, index) => {
        const isSelected = index === selectedIndex;

        card.classList.toggle(selectedCardClassName, isSelected);

        if (isSelected) {
          card.setAttribute('data-moderation-card-selected', 'true');
        } else {
          card.removeAttribute('data-moderation-card-selected');
        }
      });

      if (options.scroll) {
        cards[selectedIndex]?.scrollIntoView({
          behavior: 'smooth',
          block: 'nearest',
        });
      }
    },
    [readCards],
  );

  const getSelectedCard = useCallback(() => {
    const cards = readCards();

    if (cards.length === 0) {
      return null;
    }

    const selectedIndex = Math.min(selectedIndexRef.current, cards.length - 1);

    if (selectedIndex !== selectedIndexRef.current) {
      selectCard(selectedIndex, { scroll: false });
    }

    return cards[selectedIndex] ?? null;
  }, [readCards, selectCard]);

  const moveSelection = useCallback(
    (direction: 1 | -1) => {
      const cards = readCards();

      if (cards.length === 0) {
        return;
      }

      selectCard(selectedIndexRef.current + direction, { scroll: true });
    },
    [readCards, selectCard],
  );

  const openSelectedCard = useCallback(() => {
    const selectedCard = getSelectedCard();
    const link = selectedCard?.querySelector('a[data-hotkey-action="open"]');

    link?.click?.();
  }, [getSelectedCard]);

  const submitSelectedAction = useCallback(
    (action: ModerationHotkeyAction) => {
      const selectedCard = getSelectedCard();
      const form = selectedCard?.querySelector(
        `form[data-hotkey-action="${action}"]`,
      );

      if (!form) {
        return;
      }

      if (
        action === 'ban' &&
        !getBrowserRuntime().confirm(
          'Ban this session? This prevents the session from uploading again.',
        )
      ) {
        return;
      }

      form.requestSubmit?.();
    },
    [getSelectedCard],
  );

  useEffect(() => {
    selectCard(0, { scroll: false });

    const browser = getBrowserRuntime();
    const queue =
      browser.document.querySelector(queueSelector) ?? browser.document.body;
    const observer = new browser.MutationObserver(() => {
      selectCard(selectedIndexRef.current, { scroll: false });
    });

    observer.observe(queue, { childList: true, subtree: true });

    return () => {
      observer.disconnect();
    };
  }, [selectCard]);

  useEffect(() => {
    function handleKeyDown(event: ModerationKeyboardEvent) {
      if (
        event.defaultPrevented ||
        event.metaKey ||
        event.ctrlKey ||
        event.altKey
      ) {
        return;
      }

      if (event.key === 'Escape') {
        if (isHelpOpen && !hasOpenModal()) {
          event.preventDefault();
          setIsHelpOpen(false);
        }

        return;
      }

      if (shouldIgnoreKeyboardEvent()) {
        return;
      }

      if (event.key === '?') {
        event.preventDefault();
        setIsHelpOpen((current) => !current);
        return;
      }

      const key = event.key.length === 1 ? event.key.toLowerCase() : event.key;

      switch (key) {
        case 'ArrowDown':
        case 'j':
          event.preventDefault();
          moveSelection(1);
          return;

        case 'ArrowUp':
        case 'k':
          event.preventDefault();
          moveSelection(-1);
          return;

        case 'Enter':
        case 'o':
          if (event.repeat) {
            return;
          }

          event.preventDefault();
          openSelectedCard();
          return;

        case 'p':
          if (event.repeat) {
            return;
          }

          event.preventDefault();
          submitSelectedAction('publish');
          return;

        case 'h':
          if (event.repeat) {
            return;
          }

          event.preventDefault();
          submitSelectedAction('hide');
          return;

        case 'r':
          if (event.repeat) {
            return;
          }

          event.preventDefault();
          submitSelectedAction('reject');
          return;

        case 'b':
          if (event.repeat) {
            return;
          }

          event.preventDefault();
          submitSelectedAction('ban');
          return;

        default:
          return;
      }
    }

    const { document } = getBrowserRuntime();

    document.addEventListener('keydown', handleKeyDown);

    return () => {
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [isHelpOpen, moveSelection, openSelectedCard, submitSelectedAction]);

  if (!isHelpOpen) {
    return null;
  }

  return (
    <aside
      aria-label="Moderation keyboard shortcuts"
      aria-live="polite"
      className="moderationHotkeys__help"
    >
      <div className="moderationHotkeys__helpHeader">
        <strong>Keyboard shortcuts</strong>
        <button
          aria-label="Close keyboard shortcuts"
          className="moderationHotkeys__close"
          onClick={() => {
            setIsHelpOpen(false);
          }}
          type="button"
        >
          Esc
        </button>
      </div>
      <dl className="moderationHotkeys__list">
        <div>
          <dt>Navigate</dt>
          <dd>
            <kbd>j</kbd>/<kbd>k</kbd> or <kbd>Up</kbd>/<kbd>Down</kbd>
          </dd>
        </div>
        <div>
          <dt>Open detail</dt>
          <dd>
            <kbd>Enter</kbd> or <kbd>o</kbd>
          </dd>
        </div>
        <div>
          <dt>Decide</dt>
          <dd>
            <kbd>p</kbd> publish, <kbd>h</kbd> hide, <kbd>r</kbd> reject
          </dd>
        </div>
        <div>
          <dt>Ban session</dt>
          <dd>
            <kbd>b</kbd> with confirmation
          </dd>
        </div>
      </dl>
    </aside>
  );
}

function shouldIgnoreKeyboardEvent() {
  const activeElement = getBrowserRuntime().document.activeElement;

  if (
    activeElement &&
    (activeElement.isContentEditable ||
      activeElement.closest(
        'input, textarea, select, button, a[href], [role="button"]',
      ))
  ) {
    return true;
  }

  return hasOpenModal();
}

function hasOpenModal() {
  return Array.from(
    getBrowserRuntime().document.querySelectorAll(
      'dialog[open], [aria-modal="true"]',
    ),
  ).some((element) => {
    if (element.open !== undefined) {
      return element.open;
    }

    return (
      !element.hidden &&
      element.getAttribute('aria-hidden') !== 'true' &&
      element.getAttribute('aria-modal') === 'true'
    );
  });
}

function getBrowserRuntime() {
  return globalThis as unknown as BrowserRuntime;
}
