import {
  ArgumentsHost,
  Catch,
  ExceptionFilter,
  HttpException,
  HttpStatus,
  Logger,
} from '@nestjs/common';
import type { Response } from 'express';
import { PG_FOREIGN_KEY_VIOLATION, PG_UNIQUE_VIOLATION, pgErrorCode } from './pg-errors';

export interface ErrorBody {
  statusCode: number;
  message: string;
  details?: unknown;
}

/** Postgres error codes we translate into HTTP statuses when a service didn't handle them. */
const PG_ERROR_STATUS: Record<string, { status: number; message: string }> = {
  [PG_UNIQUE_VIOLATION]: { status: HttpStatus.CONFLICT, message: 'Already exists' },
  [PG_FOREIGN_KEY_VIOLATION]: {
    status: HttpStatus.NOT_FOUND,
    message: 'Referenced record not found',
  },
};

/** Turns any thrown error into an `ErrorBody` response. */
export function toErrorBody(exception: unknown): ErrorBody {
  if (exception instanceof HttpException) {
    const statusCode = exception.getStatus();
    const response = exception.getResponse();
    if (typeof response === 'string') return { statusCode, message: response };
    const { message, details } = response as { message?: unknown; details?: unknown };
    return {
      statusCode,
      message: Array.isArray(message)
        ? message.join(', ')
        : typeof message === 'string'
          ? message
          : exception.message,
      ...(details === undefined ? {} : { details }),
    };
  }

  const code = pgErrorCode(exception);
  const mapped = code ? PG_ERROR_STATUS[code] : undefined;
  if (mapped) return { statusCode: mapped.status, message: mapped.message };

  return { statusCode: HttpStatus.INTERNAL_SERVER_ERROR, message: 'Internal server error' };
}

@Catch()
export class AllExceptionsFilter implements ExceptionFilter {
  private readonly logger = new Logger(AllExceptionsFilter.name);

  catch(exception: unknown, host: ArgumentsHost): void {
    const body = toErrorBody(exception);
    if (body.statusCode >= 500) {
      this.logger.error(
        exception instanceof Error ? (exception.stack ?? exception.message) : exception,
      );
    }
    host.switchToHttp().getResponse<Response>().status(body.statusCode).json(body);
  }
}
