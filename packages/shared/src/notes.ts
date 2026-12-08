import { z } from 'zod';
import { idSchema, paginatedSchema, paginationQuerySchema, timestampSchema } from './common.js';

export const noteSchema = z.object({
  id: idSchema,
  userId: idSchema,
  title: z.string(),
  body: z.string(),
  tags: z.array(z.string()),
  createdAt: timestampSchema,
  updatedAt: timestampSchema,
});

export type Note = z.infer<typeof noteSchema>;

/** A note in a list, with the name of its user. */
export const noteListItemSchema = noteSchema.extend({
  user: z.object({ id: idSchema, name: z.string() }),
});

export type NoteListItem = z.infer<typeof noteListItemSchema>;

export const noteListSchema = paginatedSchema(noteListItemSchema);
export type NoteList = z.infer<typeof noteListSchema>;

/** Tags are trimmed, lowercased and de-duplicated. */
const tagsSchema = z
  .array(
    z
      .string()
      .trim()
      .toLowerCase()
      .min(1, 'Tags cannot be empty')
      .max(50, 'Tags are at most 50 characters'),
  )
  .max(20, 'At most 20 tags')
  .transform((tags) => [...new Set(tags)]);

const noteFields = {
  title: z.string().trim().min(1, 'Title is required').max(200, 'Title is too long (max 200)'),
  body: z
    .string()
    .trim()
    .min(1, 'Write something')
    .max(20_000, 'Note is too long (max 20,000 characters)'),
  tags: tagsSchema,
};

export const createNoteSchema = z.object({
  userId: idSchema,
  ...noteFields,
  tags: tagsSchema.default([]),
});

export type CreateNoteInput = z.input<typeof createNoteSchema>;
export type CreateNote = z.output<typeof createNoteSchema>;

export const updateNoteSchema = z
  .object(noteFields)
  .partial()
  .refine((v) => Object.keys(v).length > 0, { message: 'Nothing to update' });

export type UpdateNoteInput = z.input<typeof updateNoteSchema>;
export type UpdateNote = z.output<typeof updateNoteSchema>;

export const listNotesQuerySchema = paginationQuerySchema.extend({
  userId: idSchema.optional(),
});

export type ListNotesQuery = z.infer<typeof listNotesQuerySchema>;
