import { useEffect, useRef } from 'react';
import { X } from 'lucide-react';

/**
 * Dialog used for every create/edit form.
 *
 * Built on the native `<dialog>` element so focus trapping, Escape handling
 * and the top layer come from the platform instead of being reimplemented.
 * The one thing the platform does not do is close on a backdrop click, which
 * is wired up explicitly below.
 */
export function Modal({ open, onClose, title, description, children, footer }) {
  const dialogRef = useRef(null);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    if (open && !dialog.open) dialog.showModal();
    if (!open && dialog.open) dialog.close();
  }, [open]);

  // Escape fires `cancel`, not a click, so the parent's state is told here.
  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    const handleCancel = (event) => {
      event.preventDefault();
      onClose();
    };
    dialog.addEventListener('cancel', handleCancel);
    return () => dialog.removeEventListener('cancel', handleCancel);
  }, [onClose]);

  return (
    <dialog
      ref={dialogRef}
      // The dialog element itself is the backdrop hit area; clicks on the
      // inner panel stop here so only true backdrop clicks close it.
      onClick={(event) => {
        if (event.target === dialogRef.current) onClose();
      }}
      className="m-auto w-[min(32rem,calc(100vw-2rem))] rounded-xl border border-line bg-surface p-0 text-ink backdrop:bg-black/60"
    >
      <div className="flex items-start justify-between gap-4 border-b border-line px-5 py-4">
        <div>
          <h2 className="text-base font-semibold text-ink">{title}</h2>
          {description && <p className="mt-0.5 text-sm text-ink-2">{description}</p>}
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close"
          className="rounded-md p-1 text-muted hover:bg-raised hover:text-ink"
        >
          <X className="size-4" aria-hidden />
        </button>
      </div>

      <div className="max-h-[70vh] overflow-y-auto px-5 py-4">{children}</div>

      {footer && (
        <div className="flex justify-end gap-2 border-t border-line px-5 py-4">{footer}</div>
      )}
    </dialog>
  );
}
