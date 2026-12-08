import { BadRequestException } from '@nestjs/common';
import { z } from 'zod';
import { ZodValidationPipe } from './zod-validation.pipe';

describe('ZodValidationPipe', () => {
  const pipe = new ZodValidationPipe(
    z.object({ name: z.string().min(1), age: z.coerce.number().int() }),
  );

  it('returns the parsed value', () => {
    expect(pipe.transform({ name: 'Ada', age: '36' })).toEqual({ name: 'Ada', age: 36 });
  });

  it('throws a 400 with field errors on invalid input', () => {
    try {
      pipe.transform({ name: '', age: 'x' });
      throw new Error('expected the pipe to throw');
    } catch (e) {
      expect(e).toBeInstanceOf(BadRequestException);
      const body = (e as BadRequestException).getResponse() as {
        details: { fieldErrors: Record<string, string[]> };
      };
      expect(Object.keys(body.details.fieldErrors).sort()).toEqual(['age', 'name']);
    }
  });
});
