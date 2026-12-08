import { Body, Controller, Delete, Get, HttpCode, Param, Patch, Post, Query } from '@nestjs/common';
import {
  createUserSchema,
  idSchema,
  paginationQuerySchema,
  updateUserSchema,
  type CreateUser,
  type PaginationQuery,
  type UpdateUser,
  type User,
  type UserList,
  type UserWithNotes,
} from '@pg-search/shared';
import { ZodValidationPipe } from '../common/zod-validation.pipe';
import { UsersService } from './users.service';

const idPipe = new ZodValidationPipe(idSchema);

@Controller('users')
export class UsersController {
  constructor(private readonly users: UsersService) {}

  @Get()
  list(
    @Query(new ZodValidationPipe(paginationQuerySchema)) query: PaginationQuery,
  ): Promise<UserList> {
    return this.users.list(query);
  }

  @Get(':id')
  get(@Param('id', idPipe) id: string): Promise<UserWithNotes> {
    return this.users.get(id);
  }

  @Post()
  create(@Body(new ZodValidationPipe(createUserSchema)) body: CreateUser): Promise<User> {
    return this.users.create(body);
  }

  @Patch(':id')
  update(
    @Param('id', idPipe) id: string,
    @Body(new ZodValidationPipe(updateUserSchema)) body: UpdateUser,
  ): Promise<User> {
    return this.users.update(id, body);
  }

  @Delete(':id')
  @HttpCode(204)
  remove(@Param('id', idPipe) id: string): Promise<void> {
    return this.users.remove(id);
  }
}
