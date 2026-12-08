import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { ApiError } from '../../api/client';
import { UserForm } from './UserForm';

const setup = (onSubmit = vi.fn().mockResolvedValue(undefined)) => {
  const user = userEvent.setup();
  render(<UserForm submitLabel="Create user" onSubmit={onSubmit} />);
  return { user, onSubmit };
};

describe('UserForm', () => {
  it('shows field errors on an empty submit and does not call onSubmit', async () => {
    const { user, onSubmit } = setup();

    await user.click(screen.getByRole('button', { name: 'Create user' }));

    expect(await screen.findByText('Name is required')).toBeInTheDocument();
    expect(screen.getByText('Enter a valid email address')).toBeInTheDocument();
    expect(screen.getByLabelText('Name')).toHaveAttribute('aria-invalid', 'true');
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it('submits valid values', async () => {
    const { user, onSubmit } = setup();

    await user.type(screen.getByLabelText('Name'), 'Alice Example');
    await user.type(screen.getByLabelText('Email'), 'alice@example.com');
    await user.click(screen.getByRole('button', { name: 'Create user' }));

    await waitFor(() =>
      expect(onSubmit).toHaveBeenCalledWith({
        name: 'Alice Example',
        email: 'alice@example.com',
        bio: '',
      }),
    );
  });

  it('shows a 409 email conflict on the email field until the email is edited', async () => {
    const conflict = new ApiError(409, 'Email is already in use', {
      statusCode: 409,
      message: 'Email is already in use',
      details: { formErrors: [], fieldErrors: { email: ['Email is already in use'] } },
    });
    const { user } = setup(vi.fn().mockRejectedValue(conflict));

    await user.type(screen.getByLabelText('Name'), 'Alice Example');
    await user.type(screen.getByLabelText('Email'), 'alice@example.com');
    await user.click(screen.getByRole('button', { name: 'Create user' }));

    expect(await screen.findByText('Email is already in use')).toBeInTheDocument();
    expect(screen.getByLabelText('Email')).toHaveAttribute('aria-invalid', 'true');
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();

    await user.type(screen.getByLabelText('Email'), 'm');
    expect(screen.queryByText('Email is already in use')).not.toBeInTheDocument();
  });

  it('shows other server errors above the buttons', async () => {
    const { user } = setup(
      vi.fn().mockRejectedValue(new ApiError(0, 'Could not reach the server')),
    );

    await user.type(screen.getByLabelText('Name'), 'Alice Example');
    await user.type(screen.getByLabelText('Email'), 'alice@example.com');
    await user.click(screen.getByRole('button', { name: 'Create user' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('Could not reach the server');
  });
});
