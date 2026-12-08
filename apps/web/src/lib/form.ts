import { ApiError } from '../api/client';

/** First error message on a TanStack Form field (string or Standard Schema issue). */
export function firstError(errors: readonly unknown[]): string | undefined {
  for (const e of errors) {
    if (typeof e === 'string' && e) return e;
    if (e && typeof e === 'object' && 'message' in e && typeof e.message === 'string') {
      return e.message;
    }
  }
  return undefined;
}

/** Splits an API error into per-field messages and one form-level message. */
export function serverErrors(error: unknown): {
  fields: Record<string, string>;
  form: string | null;
} {
  if (error instanceof ApiError) {
    const fields = Object.fromEntries(
      Object.entries(error.fieldErrors).map(([name, messages]) => [name, messages[0]!]),
    );
    const form = Object.keys(fields).length > 0 ? null : (error.formErrors[0] ?? error.message);
    return { fields, form };
  }
  return { fields: {}, form: error instanceof Error ? error.message : 'Something went wrong' };
}
