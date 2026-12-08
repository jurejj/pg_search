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

/** Field rules, shared by the API schemas below and the web forms. */
export const userNameSchema = z
  .string()
  .trim()
  .min(1, 'Name is required')
  .max(200, 'Name is too long (max 200)');

/** Stored lowercased, so uniqueness is effectively case-insensitive. */
export const userEmailSchema = z
  .string()
  .trim()
  .toLowerCase()
  .pipe(z.email('Enter a valid email address').max(320, 'Email is too long'));

export const userBioSchema = z.string().trim().max(5_000, 'Bio is too long (max 5,000 characters)');

const userFields = {
  name: userNameSchema,
  email: userEmailSchema,
  /** An empty bio is stored as null. */
  bio: userBioSchema.nullable().transform((v) => (v ? v : null)),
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
