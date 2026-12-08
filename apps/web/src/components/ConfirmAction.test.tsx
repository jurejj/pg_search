import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { ConfirmAction } from './ConfirmAction';

const renderAction = (props: { isPending?: boolean } = {}) => {
  const onConfirm = vi.fn();
  render(
    <ConfirmAction
      label="Delete"
      prompt="Delete this note?"
      confirmLabel="Delete note"
      onConfirm={onConfirm}
      {...props}
    />,
  );
  return { user: userEvent.setup(), onConfirm };
};

describe('ConfirmAction', () => {
  it('asks before running the action', async () => {
    const { user, onConfirm } = renderAction();

    await user.click(screen.getByRole('button', { name: 'Delete' }));
    expect(screen.getByRole('group', { name: 'Delete this note?' })).toBeInTheDocument();
    expect(onConfirm).not.toHaveBeenCalled();

    await user.click(screen.getByRole('button', { name: 'Delete note' }));
    expect(onConfirm).toHaveBeenCalledOnce();
  });

  it('can be cancelled', async () => {
    const { user, onConfirm } = renderAction();

    await user.click(screen.getByRole('button', { name: 'Delete' }));
    await user.click(screen.getByRole('button', { name: 'Cancel' }));

    expect(screen.getByRole('button', { name: 'Delete' })).toBeInTheDocument();
    expect(onConfirm).not.toHaveBeenCalled();
  });

  it('disables both buttons while pending', async () => {
    const { user } = renderAction({ isPending: true });

    await user.click(screen.getByRole('button', { name: 'Delete' }));

    expect(screen.getByRole('button', { name: 'Deleting…' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Cancel' })).toBeDisabled();
  });
});
