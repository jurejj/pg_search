import { Body, Controller, Delete, Get, HttpCode, Param, Patch, Post, Query } from '@nestjs/common';
import {
  createNoteSchema,
  idSchema,
  listNotesQuerySchema,
  updateNoteSchema,
  type CreateNote,
  type ListNotesQuery,
  type Note,
  type NoteList,
  type NoteListItem,
  type UpdateNote,
} from '@pg-search/shared';
import { ZodValidationPipe } from '../common/zod-validation.pipe';
import { NotesService } from './notes.service';

const idPipe = new ZodValidationPipe(idSchema);

@Controller('notes')
export class NotesController {
  constructor(private readonly notes: NotesService) {}

  @Get()
  list(
    @Query(new ZodValidationPipe(listNotesQuerySchema)) query: ListNotesQuery,
  ): Promise<NoteList> {
    return this.notes.list(query);
  }

  @Get(':id')
  get(@Param('id', idPipe) id: string): Promise<NoteListItem> {
    return this.notes.get(id);
  }

  @Post()
  create(@Body(new ZodValidationPipe(createNoteSchema)) body: CreateNote): Promise<Note> {
    return this.notes.create(body);
  }

  @Patch(':id')
  update(
    @Param('id', idPipe) id: string,
    @Body(new ZodValidationPipe(updateNoteSchema)) body: UpdateNote,
  ): Promise<Note> {
    return this.notes.update(id, body);
  }

  @Delete(':id')
  @HttpCode(204)
  remove(@Param('id', idPipe) id: string): Promise<void> {
    return this.notes.remove(id);
  }
}
