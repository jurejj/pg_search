import { Inject, Injectable, NotFoundException } from '@nestjs/common';
import { desc, eq, type SQL } from 'drizzle-orm';
import type {
  CreateNote,
  ListNotesQuery,
  Note,
  NoteList,
  NoteListItem,
  UpdateNote,
} from '@pg-search/shared';
import { DRIZZLE, type Db } from '../db/db.module';
import { notes, users } from '../db/schema';
import { isForeignKeyViolation } from '../common/pg-errors';
import { toNote } from './notes.mapper';

@Injectable()
export class NotesService {
  constructor(@Inject(DRIZZLE) private readonly db: Db) {}

  /** Notes joined with their user's id and name, newest first. */
  private selectWithUser(where: SQL | undefined) {
    return this.db
      .select({ note: notes, user: { id: users.id, name: users.name } })
      .from(notes)
      .innerJoin(users, eq(users.id, notes.userId))
      .where(where)
      .orderBy(desc(notes.createdAt), desc(notes.id));
  }

  async list({ limit, offset, userId }: ListNotesQuery): Promise<NoteList> {
    const where = userId ? eq(notes.userId, userId) : undefined;
    const [rows, total] = await Promise.all([
      this.selectWithUser(where).limit(limit).offset(offset),
      this.db.$count(notes, where),
    ]);
    return {
      items: rows.map(({ note, user }) => ({ ...toNote(note), user })),
      total,
      limit,
      offset,
    };
  }

  async get(id: string): Promise<NoteListItem> {
    const [row] = await this.selectWithUser(eq(notes.id, id)).limit(1);
    if (!row) throw new NotFoundException('Note not found');
    return { ...toNote(row.note), user: row.user };
  }

  async create(input: CreateNote): Promise<Note> {
    try {
      const [row] = await this.db.insert(notes).values(input).returning();
      return toNote(row!);
    } catch (error) {
      if (isForeignKeyViolation(error)) throw new NotFoundException('User not found');
      throw error;
    }
  }

  async update(id: string, patch: UpdateNote): Promise<Note> {
    const [row] = await this.db.update(notes).set(patch).where(eq(notes.id, id)).returning();
    if (!row) throw new NotFoundException('Note not found');
    return toNote(row);
  }

  async remove(id: string): Promise<void> {
    const deleted = await this.db.delete(notes).where(eq(notes.id, id)).returning({ id: notes.id });
    if (deleted.length === 0) throw new NotFoundException('Note not found');
  }
}
