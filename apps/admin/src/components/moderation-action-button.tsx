'use client';

import { useFormStatus } from 'react-dom';

type ModerationActionButtonProps = {
  children: string;
  hotkeyAction: string;
  pendingLabel: string;
  variant?: 'ghost' | 'primary';
};

export function ModerationActionButton({
  children,
  hotkeyAction,
  pendingLabel,
  variant = 'ghost',
}: ModerationActionButtonProps) {
  const { pending } = useFormStatus();

  return (
    <button
      aria-disabled={pending}
      className={`button button--${variant}`}
      data-hotkey-action={hotkeyAction}
      data-hotkey-button={hotkeyAction}
      disabled={pending}
      type="submit"
    >
      {pending ? pendingLabel : children}
    </button>
  );
}
