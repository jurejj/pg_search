import { ConflictException, Inject, Injectable, NotFoundException } from '@nestjs/common';
import { desc, eq, getTableColumns, sql } from 'drizzle-orm';
import type {
  CreateUser,
  PaginationQuery,
  UpdateUser,
  UserList,
  User,
  UserWithNotes,
} from '@pg-search/shared';
import { DRIZZLE, type Db } from '../db/db.module';
import { notes, users } from '../db/schema';
import { isUniqueViolation } from '../common/pg-errors';
import { toNote } from '../notes/notes.mapper';
import { toUser } from './users.mapper';

const emailTaken = () =>
  new ConflictException({
    message: 'Email is already in use',
    details: { fieldErrors: { email: ['Email is already in use'] } },
  });

@Injectable()
export class UsersService {
  constructor(@Inject(DRIZZLE) private readonly db: Db) {}

  async list({ limit, offset }: PaginationQuery): Promise<UserList> {
    const [rows, total] = await Promise.all([
      this.db
        .select({ ...getTableColumns(users), noteCount: sql<number>`count(${notes.id})::int` })
        .from(users)
        .leftJoin(notes, eq(notes.userId, users.id))
        .groupBy(users.id)
        .orderBy(desc(users.createdAt), desc(users.id))
        .limit(limit)
        .offset(offset),
      this.db.$count(users),
    ]);
    return {
      items: rows.map(({ noteCount, ...row }) => ({ ...toUser(row), noteCount })),
      total,
      limit,
      offset,
    };
  }

  async get(id: string): Promise<UserWithNotes> {
    const row = await this.db.query.users.findFirst({
      where: eq(users.id, id),
      with: { notes: { orderBy: [desc(notes.createdAt), desc(notes.id)] } },
    });
    if (!row) throw new NotFoundException('User not found');
    return { ...toUser(row), notes: row.notes.map(toNote) };
  }

  async create(input: CreateUser): Promise<User> {
    try {
      const [row] = await this.db.insert(users).values(input).returning();
      return toUser(row!);
    } catch (error) {
      if (isUniqueViolation(error)) throw emailTaken();
      throw error;
    }
  }

  async update(id: string, patch: UpdateUser): Promise<User> {
    try {
      const [row] = await this.db.update(users).set(patch).where(eq(users.id, id)).returning();
      if (!row) throw new NotFoundException('User not found');
      return toUser(row);
    } catch (error) {
      if (isUniqueViolation(error)) throw emailTaken();
      throw error;
    }
  }

  /** Deletes the user; their notes go with them (ON DELETE CASCADE). */
  async remove(id: string): Promise<void> {
    const deleted = await this.db.delete(users).where(eq(users.id, id)).returning({ id: users.id });
    if (deleted.length === 0) throw new NotFoundException('User not found');
  }
}
