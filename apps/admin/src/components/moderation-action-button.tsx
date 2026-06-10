'use client';

import type { MouseEvent } from 'react';
import { useFormStatus } from 'react-dom';

type ModerationActionButtonProps = {
  children: string;
  confirmMessage?: string;
  hotkeyAction: string;
  pendingLabel: string;
  variant?: 'ghost' | 'primary';
};

export function ModerationActionButton({
  children,
  confirmMessage,
  hotkeyAction,
  pendingLabel,
  variant = 'ghost',
}: ModerationActionButtonProps) {
  const { pending } = useFormStatus();

  function handleClick(event: MouseEvent<HTMLButtonElement>) {
    const browser = globalThis as unknown as {
      confirm?: (message: string) => boolean;
    };

    if (confirmMessage && browser.confirm && !browser.confirm(confirmMessage)) {
      event.preventDefault();
    }
  }

  return (
    <button
      aria-disabled={pending}
      className={`button button--${variant}`}
      data-hotkey-action={hotkeyAction}
      data-hotkey-button={hotkeyAction}
      disabled={pending}
      onClick={handleClick}
      type="submit"
    >
      {pending ? pendingLabel : children}
    </button>
  );
}
