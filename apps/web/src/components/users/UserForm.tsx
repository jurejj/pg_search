import { useForm, useStore } from '@tanstack/react-form';
import { useId, useState } from 'react';
import { z } from 'zod';
import { userBioSchema, userEmailSchema, userNameSchema } from '@pg-search/shared';
import { firstError, serverErrors } from '../../lib/form';
import { Button, Field, Input, Textarea } from '../ui';

export interface UserFormValues {
  name: string;
  email: string;
  bio: string;
}

const EMPTY: UserFormValues = { name: '', email: '', bio: '' };

/** The API's rules, typed for the form (bio is always a string here; empty means none). */
const userFormSchema = z.object({
  name: userNameSchema,
  email: userEmailSchema,
  bio: userBioSchema,
});

/**
 * Create/edit form for a user. Validates with the shared Zod schema; server field errors
 * (e.g. a taken email) show on their field until that field is edited.
 */
export function UserForm({
  initialValues = EMPTY,
  submitLabel,
  onSubmit,
  onCancel,
}: {
  initialValues?: UserFormValues;
  submitLabel: string;
  onSubmit: (values: UserFormValues) => Promise<unknown>;
  onCancel?: () => void;
}) {
  const id = useId();
  const [fieldServerErrors, setFieldServerErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);

  const form = useForm({
    defaultValues: initialValues,
    validators: { onChange: userFormSchema },
    onSubmit: async ({ value }) => {
      setFormError(null);
      try {
        await onSubmit(value);
      } catch (error) {
        const errors = serverErrors(error);
        setFieldServerErrors(errors.fields);
        setFormError(errors.form);
      }
    },
  });
  const submitted = useStore(form.store, (s) => s.submissionAttempts > 0);

  const clearServerError = (name: string) =>
    setFieldServerErrors(({ [name]: _removed, ...rest }) => rest);

  return (
    <form
      noValidate
      className="grid gap-4"
      onSubmit={(e) => {
        e.preventDefault();
        e.stopPropagation();
        void form.handleSubmit();
      }}
    >
      <form.Field name="name">
        {(field) => {
          const error =
            fieldServerErrors.name ??
            (field.state.meta.isBlurred || submitted
              ? firstError(field.state.meta.errors)
              : undefined);
          return (
            <Field label="Name" htmlFor={`${id}-name`} error={error}>
              <Input
                id={`${id}-name`}
                value={field.state.value}
                onBlur={field.handleBlur}
                onChange={(e) => {
                  clearServerError('name');
                  field.handleChange(e.target.value);
                }}
                aria-invalid={!!error}
                aria-describedby={error ? `${id}-name-error` : undefined}
                autoComplete="off"
              />
            </Field>
          );
        }}
      </form.Field>

      <form.Field name="email">
        {(field) => {
          const error =
            fieldServerErrors.email ??
            (field.state.meta.isBlurred || submitted
              ? firstError(field.state.meta.errors)
              : undefined);
          return (
            <Field label="Email" htmlFor={`${id}-email`} error={error}>
              <Input
                id={`${id}-email`}
                type="email"
                value={field.state.value}
                onBlur={field.handleBlur}
                onChange={(e) => {
                  clearServerError('email');
                  field.handleChange(e.target.value);
                }}
                aria-invalid={!!error}
                aria-describedby={error ? `${id}-email-error` : undefined}
                autoComplete="off"
              />
            </Field>
          );
        }}
      </form.Field>

      <form.Field name="bio">
        {(field) => {
          const error =
            fieldServerErrors.bio ??
            (field.state.meta.isBlurred || submitted
              ? firstError(field.state.meta.errors)
              : undefined);
          return (
            <Field label="Bio" htmlFor={`${id}-bio`} error={error} hint="Optional">
              <Textarea
                id={`${id}-bio`}
                rows={3}
                value={field.state.value}
                onBlur={field.handleBlur}
                onChange={(e) => {
                  clearServerError('bio');
                  field.handleChange(e.target.value);
                }}
                aria-invalid={!!error}
                aria-describedby={error ? `${id}-bio-error` : undefined}
              />
            </Field>
          );
        }}
      </form.Field>

      {formError && (
        <p role="alert" className="text-sm text-rose-600">
          {formError}
        </p>
      )}

      <form.Subscribe selector={(s) => s.isSubmitting}>
        {(isSubmitting) => (
          <div className="flex gap-2">
            <Button type="submit" variant="primary" disabled={isSubmitting}>
              {isSubmitting ? 'Saving…' : submitLabel}
            </Button>
            {onCancel && (
              <Button onClick={onCancel} disabled={isSubmitting}>
                Cancel
              </Button>
            )}
          </div>
        )}
      </form.Subscribe>
    </form>
  );
}
