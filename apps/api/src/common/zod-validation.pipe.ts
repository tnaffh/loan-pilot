import { BadRequestException, type PipeTransform } from '@nestjs/common';
import { ZodError, type ZodType, type ZodTypeDef } from 'zod';

/**
 * Validates and parses an incoming payload against a Zod schema, returning the
 * typed, parsed value. Reuses the shared schemas from `@loan-pilot/domain` so
 * the API and the web forms enforce identical rules.
 */
export class ZodValidationPipe<T> implements PipeTransform<unknown, T> {
  // Input is `unknown`: schemas with defaults or transforms parse to a
  // different shape than they accept.
  constructor(private readonly schema: ZodType<T, ZodTypeDef, unknown>) {}

  transform(value: unknown): T {
    try {
      return this.schema.parse(value);
    } catch (error) {
      if (error instanceof ZodError) {
        throw new BadRequestException({
          message: 'Validation failed',
          issues: error.issues.map((issue) => ({
            path: issue.path.join('.'),
            message: issue.message,
          })),
        });
      }

      throw error;
    }
  }
}
