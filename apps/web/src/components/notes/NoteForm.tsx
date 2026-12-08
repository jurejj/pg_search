import { useForm, useStore } from '@tanstack/react-form';
import { useId, useState } from 'react';
import { z } from 'zod';
import { createNoteSchema } from '@pg-search/shared';
import { firstError, serverErrors } from '../../lib/form';
import { Button, Field, Input, Textarea } from '../ui';

export interface NoteFormValues {
  title: string;
  body: string;
  /** Comma-separated in the form; split into a list on submit. */
  tags: string;
}

export interface NoteInput {
  title: string;
  body: string;
  tags: string[];
}

export const splitTags = (text: string): string[] =>
  text
    .split(',')
    .map((t) => t.trim())
    .filter(Boolean);

/** Same rules as the API, with tags typed as "a, b, c". */
const noteFormSchema = z.object({
  title: createNoteSchema.shape.title,
  body: createNoteSchema.shape.body,
  tags: z.string().transform(splitTags).pipe(createNoteSchema.shape.tags.unwrap()),
});

const EMPTY: NoteFormValues = { title: '', body: '', tags: '' };

export function NoteForm({
  initialValues = EMPTY,
  submitLabel,
  onSubmit,
  onCancel,
}: {
  initialValues?: NoteFormValues;
  submitLabel: string;
  onSubmit: (values: NoteInput) => Promise<unknown>;
  onCancel?: () => void;
}) {
  const id = useId();
  const [fieldServerErrors, setFieldServerErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);

  const form = useForm({
    defaultValues: initialValues,
    validators: { onChange: noteFormSchema },
    onSubmit: async ({ value }) => {
      setFormError(null);
      try {
        await onSubmit({ title: value.title, body: value.body, tags: splitTags(value.tags) });
      } catch (error) {
        const errors = serverErrors(error);
        setFieldServerErrors(errors.fields);
        setFormError(errors.form);
      }
    },
  });
  const submitted = useStore(form.store, (s) => s.submissionAttempts > 0);

  const errorFor = (name: keyof NoteFormValues, errors: readonly unknown[], blurred: boolean) =>
    fieldServerErrors[name] ?? (blurred || submitted ? firstError(errors) : undefined);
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
      <form.Field name="title">
        {(field) => {
          const error = errorFor('title', field.state.meta.errors, field.state.meta.isBlurred);
          return (
            <Field label="Title" htmlFor={`${id}-title`} error={error}>
              <Input
                id={`${id}-title`}
                value={field.state.value}
                onBlur={field.handleBlur}
                onChange={(e) => {
                  clearServerError('title');
                  field.handleChange(e.target.value);
                }}
                aria-invalid={!!error}
                aria-describedby={error ? `${id}-title-error` : undefined}
              />
            </Field>
          );
        }}
      </form.Field>

      <form.Field name="body">
        {(field) => {
          const error = errorFor('body', field.state.meta.errors, field.state.meta.isBlurred);
          return (
            <Field label="Note" htmlFor={`${id}-body`} error={error}>
              <Textarea
                id={`${id}-body`}
                rows={6}
                value={field.state.value}
                onBlur={field.handleBlur}
                onChange={(e) => {
                  clearServerError('body');
                  field.handleChange(e.target.value);
                }}
                aria-invalid={!!error}
                aria-describedby={error ? `${id}-body-error` : undefined}
              />
            </Field>
          );
        }}
      </form.Field>

      <form.Field name="tags">
        {(field) => {
          const error = errorFor('tags', field.state.meta.errors, field.state.meta.isBlurred);
          return (
            <Field
              label="Tags"
              htmlFor={`${id}-tags`}
              error={error}
              hint="Optional, comma-separated, e.g. cooking, dinner"
            >
              <Input
                id={`${id}-tags`}
                value={field.state.value}
                onBlur={field.handleBlur}
                onChange={(e) => {
                  clearServerError('tags');
                  field.handleChange(e.target.value);
                }}
                aria-invalid={!!error}
                aria-describedby={error ? `${id}-tags-error` : undefined}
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
