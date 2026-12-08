import { z } from 'zod';
import { idSchema, paginatedSchema, timestampSchema } from './common.js';
import { noteSchema } from './notes.js';

export const userSchema = z.object({
  id: idSchema,
  name: z.string(),
  email: z.email(),
  bio: z.string().nullable(),
  createdAt: timestampSchema,
  updatedAt: timestampSchema,
});

export type User = z.infer<typeof userSchema>;

/** A user in a list, with how many notes they have. */
export const userListItemSchema = userSchema.extend({
  noteCount: z.number().int().min(0),
});

export type UserListItem = z.infer<typeof userListItemSchema>;

export const userListSchema = paginatedSchema(userListItemSchema);
export type UserList = z.infer<typeof userListSchema>;

/** A single user with all their notes, newest first. */
export const userWithNotesSchema = userSchema.extend({
  notes: z.array(noteSchema),
});

export type UserWithNotes = z.infer<typeof userWithNotesSchema>;

const userFields = {
  name: z.string().trim().min(1).max(200),
  /** Stored lowercased, so uniqueness is effectively case-insensitive. */
  email: z.string().trim().toLowerCase().pipe(z.email().max(320)),
  /** An empty bio is stored as null. */
  bio: z
    .string()
    .trim()
    .max(5_000)
    .nullable()
    .transform((v) => (v ? v : null)),
};

export const createUserSchema = z.object({
  ...userFields,
  bio: userFields.bio.optional().transform((v) => v ?? null),
});

export type CreateUserInput = z.input<typeof createUserSchema>;
export type CreateUser = z.output<typeof createUserSchema>;

export const updateUserSchema = z
  .object(userFields)
  .partial()
  .refine((v) => Object.keys(v).length > 0, { message: 'Nothing to update' });

export type UpdateUserInput = z.input<typeof updateUserSchema>;
export type UpdateUser = z.output<typeof updateUserSchema>;
