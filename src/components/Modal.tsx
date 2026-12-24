import { useLayoutEffect, useRef } from 'react';
import type { FC, ReactNode } from 'react';

interface ModalProps {
  label: string;
  onClose: () => void;
  children: ReactNode;
}

// A native dialog keeps focus inside, closes with Escape or Android's back
// gesture, and returns focus to the button that opened it. Mark the control to
// focus first with data-autofocus.
export const Modal: FC<ModalProps> = ({ label, onClose, children }) => {
  const dialogRef = useRef<HTMLDialogElement | null>(null);

  useLayoutEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    dialog.showModal();
    dialog.querySelector<HTMLElement>('[data-autofocus]')?.focus();
    return () => dialog.close();
  }, []);

  return (
    <dialog
      ref={dialogRef}
      className="modal-overlay"
      aria-label={label}
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      {children}
    </dialog>
  );
};
