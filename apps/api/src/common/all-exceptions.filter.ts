import {
  ArgumentsHost,
  Catch,
  ExceptionFilter,
  HttpException,
  HttpStatus,
  Logger,
} from '@nestjs/common';
import type { Response } from 'express';

export interface ErrorBody {
  statusCode: number;
  message: string;
  details?: unknown;
}

/** Postgres error codes we translate into HTTP statuses. */
const PG_ERROR_STATUS: Record<string, { status: number; message: string }> = {
  '23505': { status: HttpStatus.CONFLICT, message: 'Already exists' }, // unique_violation
  '23503': { status: HttpStatus.NOT_FOUND, message: 'Referenced record not found' }, // foreign_key_violation
};

/** Finds a Postgres error code on the error or its `cause` chain (Drizzle wraps pg errors). */
function pgErrorCode(error: unknown): string | undefined {
  for (let e: unknown = error, depth = 0; e && typeof e === 'object' && depth < 5; depth++) {
    if ('code' in e && typeof e.code === 'string' && /^[0-9A-Z]{5}$/.test(e.code)) return e.code;
    e = 'cause' in e ? e.cause : undefined;
  }
  return undefined;
}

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
