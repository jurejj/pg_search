import { BadRequestException, NotFoundException } from '@nestjs/common';
import { toErrorBody } from './all-exceptions.filter';

describe('toErrorBody', () => {
  it('keeps status, message and details from an HttpException with an object body', () => {
    const body = toErrorBody(
      new BadRequestException({ message: 'Validation failed', details: { fieldErrors: {} } }),
    );
    expect(body).toEqual({
      statusCode: 400,
      message: 'Validation failed',
      details: { fieldErrors: {} },
    });
  });

  it('uses the default message of a plain HttpException', () => {
    expect(toErrorBody(new NotFoundException('User not found'))).toEqual({
      statusCode: 404,
      message: 'User not found',
    });
  });

  it('maps a Postgres unique violation, also when wrapped in a cause, to 409', () => {
    const pgError = Object.assign(new Error('duplicate key'), { code: '23505' });
    const wrapped = new Error('Failed query', { cause: pgError });
    expect(toErrorBody(pgError).statusCode).toBe(409);
    expect(toErrorBody(wrapped).statusCode).toBe(409);
  });

  it('maps a foreign key violation to 404', () => {
    const pgError = Object.assign(new Error('fk'), { code: '23503' });
    expect(toErrorBody(pgError).statusCode).toBe(404);
  });

  it('hides unknown errors behind a generic 500', () => {
    expect(toErrorBody(new Error('secret internals'))).toEqual({
      statusCode: 500,
      message: 'Internal server error',
    });
  });
});
