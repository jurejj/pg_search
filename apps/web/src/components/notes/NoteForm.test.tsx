import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { NoteForm, splitTags } from './NoteForm';

describe('splitTags', () => {
  it('splits on commas and drops blanks', () => {
    expect(splitTags(' cooking, ,dinner ,')).toEqual(['cooking', 'dinner']);
  });
});

describe('NoteForm', () => {
  it('requires a title and a body', async () => {
    const user = userEvent.setup();
    const onSubmit = vi.fn();
    render(<NoteForm submitLabel="Add note" onSubmit={onSubmit} />);

    await user.click(screen.getByRole('button', { name: 'Add note' }));

    expect(await screen.findByText('Title is required')).toBeInTheDocument();
    expect(screen.getByText('Write something')).toBeInTheDocument();
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it('submits the comma-separated tags as a list', async () => {
    const user = userEvent.setup();
    const onSubmit = vi.fn().mockResolvedValue(undefined);
    render(<NoteForm submitLabel="Add note" onSubmit={onSubmit} />);

    await user.type(screen.getByLabelText('Title'), 'Pasta night');
    await user.type(screen.getByLabelText('Note'), 'Boil the water first.');
    await user.type(screen.getByLabelText(/Tags/), 'cooking, dinner');
    await user.click(screen.getByRole('button', { name: 'Add note' }));

    await waitFor(() =>
      expect(onSubmit).toHaveBeenCalledWith({
        title: 'Pasta night',
        body: 'Boil the water first.',
        tags: ['cooking', 'dinner'],
      }),
    );
  });
});
