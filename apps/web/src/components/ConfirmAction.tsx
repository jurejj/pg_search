import { useState } from 'react';
import { Button } from './ui';

/** A destructive action that asks once more, inline, before running. */
export function ConfirmAction({
  label,
  prompt,
  confirmLabel,
  pendingLabel = 'Deleting…',
  onConfirm,
  isPending = false,
}: {
  label: string;
  prompt: string;
  confirmLabel: string;
  pendingLabel?: string;
  onConfirm: () => void;
  isPending?: boolean;
}) {
  const [asking, setAsking] = useState(false);

  if (!asking) {
    return (
      <Button
        variant="ghost"
        className="text-rose-600 hover:text-rose-700"
        onClick={() => setAsking(true)}
      >
        {label}
      </Button>
    );
  }
  return (
    <div role="group" aria-label={prompt} className="inline-flex flex-wrap items-center gap-2">
      <span className="text-sm text-slate-700">{prompt}</span>
      <Button onClick={() => setAsking(false)} disabled={isPending}>
        Cancel
      </Button>
      <Button variant="danger" onClick={onConfirm} disabled={isPending}>
        {isPending ? pendingLabel : confirmLabel}
      </Button>
    </div>
  );
}
