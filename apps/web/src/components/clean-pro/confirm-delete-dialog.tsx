'use client';

import { useEffect, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';

export function ConfirmDeleteDialog({
  open,
  title,
  description,
  warning,
  confirmText,
  confirmLabel = 'Delete Permanently',
  requireArchiveCheckbox = false,
  archiveDownloaded = false,
  onDownloadArchive,
  isPending = false,
  onCancel,
  onConfirm,
}: {
  open: boolean;
  title: string;
  description: string;
  warning?: string;
  confirmText?: string;
  confirmLabel?: string;
  requireArchiveCheckbox?: boolean;
  archiveDownloaded?: boolean;
  onDownloadArchive?: () => void;
  isPending?: boolean;
  onCancel: () => void;
  onConfirm: () => void;
}) {
  const [typed, setTyped] = useState('');

  useEffect(() => {
    if (!open) {
      setTyped('');
      return;
    }
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !isPending) {
        onCancel();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, isPending, onCancel]);

  if (!open) return null;

  const needsTyping = Boolean(confirmText);
  const typeMatches = !needsTyping || typed.trim().toLowerCase() === confirmText!.toLowerCase();
  const archiveOk = !requireArchiveCheckbox || archiveDownloaded;
  const canConfirm = typeMatches && archiveOk && !isPending;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="confirm-delete-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-[2px]"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget && !isPending) onCancel();
      }}
    >
      <div className="w-full max-w-[460px] rounded-[12px] border border-[var(--bd)] bg-[var(--sf)] p-5 shadow-xl">
        <div className="mb-3 flex items-start justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <span className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-[8px] border border-[var(--err-border)] bg-[var(--err-tint)] text-[var(--err-text)]">
              <i className="bi bi-exclamation-triangle" aria-hidden="true" />
            </span>
            <h2 id="confirm-delete-title" className="m-0 text-[16px] font-bold text-[var(--tx)]">
              {title}
            </h2>
          </div>
          <button
            type="button"
            aria-label="Close dialog"
            disabled={isPending}
            onClick={onCancel}
            className="cursor-pointer rounded-[6px] border border-transparent px-1.5 py-0.5 text-[var(--mu)] hover:border-[var(--bd)] hover:text-[var(--tx)]"
          >
            <i className="bi bi-x-lg" aria-hidden="true" />
          </button>
        </div>

        <p className="mb-3 text-[13.5px] leading-relaxed text-[var(--mu)]">{description}</p>

        {warning && (
          <div className="mb-3 rounded-[8px] border border-[var(--warn-border)] bg-[var(--warn-tint)] px-3 py-2 text-[12.5px] text-[var(--warn-text)]">
            {warning}
          </div>
        )}

        {requireArchiveCheckbox && (
          <div className="mb-3 rounded-[8px] border border-[var(--bd)] bg-[var(--bg)] p-3 text-[12.5px]">
            <div className="mb-2 flex items-center justify-between gap-2">
              <span className="font-medium text-[var(--tx)]">
                Step 1: Download TXT archive backup
              </span>
              {archiveDownloaded ? (
                <span className="font-semibold text-[var(--ok-text)]">
                  <i className="bi bi-check-circle mr-1" />
                  Downloaded
                </span>
              ) : null}
            </div>
            {onDownloadArchive && (
              <Button variant="outline" size="sm" type="button" onClick={onDownloadArchive}>
                <i className="bi bi-filetype-txt" aria-hidden="true" />
                {archiveDownloaded ? 'Download Again' : 'Download TXT Export'}
              </Button>
            )}
          </div>
        )}

        {needsTyping && (
          <div className="mb-4">
            <label
              htmlFor="confirm-delete-input"
              className="mb-1.5 block text-[12.5px] font-medium text-[var(--tx)]"
            >
              Type <code className="font-mono text-[var(--err-text)]">{confirmText}</code> to
              confirm:
            </label>
            <Input
              id="confirm-delete-input"
              value={typed}
              onChange={(e) => setTyped(e.target.value)}
              placeholder={confirmText}
              autoComplete="off"
              autoFocus
            />
          </div>
        )}

        <div className="flex items-center justify-end gap-2 pt-1">
          <Button type="button" variant="outline" disabled={isPending} onClick={onCancel}>
            Cancel
          </Button>
          <Button type="button" variant="danger" disabled={!canConfirm} onClick={onConfirm}>
            {isPending ? (
              <>
                <i className="bi bi-arrow-repeat animate-spin" aria-hidden="true" />
                Deleting...
              </>
            ) : (
              confirmLabel
            )}
          </Button>
        </div>
      </div>
    </div>
  );
}
