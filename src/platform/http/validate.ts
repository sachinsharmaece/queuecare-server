import type { Request, RequestHandler } from 'express';
import type { z } from 'zod';
import { AppError } from '../errors/app-error.js';

export type RequestSchemas = {
  body?: z.ZodType;
  params?: z.ZodType;
  query?: z.ZodType;
};

type Parsed<Schema, Fallback> = Schema extends z.ZodType ? z.output<Schema> : Fallback;

// The request type a handler sees after validate(schemas) has run.
export type ValidatedRequest<S extends RequestSchemas> = Request<
  Parsed<S['params'], Request['params']>,
  unknown,
  Parsed<S['body'], unknown>,
  Parsed<S['query'], Request['query']>
>;

type ValidationIssue = { location: keyof RequestSchemas; path: string; message: string };

function collectIssues(location: keyof RequestSchemas, error: z.ZodError): ValidationIssue[] {
  return error.issues.map((issue) => ({
    location,
    path: issue.path.map(String).join('.'),
    message: issue.message,
  }));
}

// Schemas come from src/contracts/ so the server and the generated client types agree.
// Parsed values replace the raw ones, so handlers get coerced and defaulted data.
export function validate(schemas: RequestSchemas): RequestHandler {
  return (req, _res, next) => {
    const issues: ValidationIssue[] = [];

    if (schemas.params) {
      const result = schemas.params.safeParse(req.params);
      if (result.success) req.params = result.data as Request['params'];
      else issues.push(...collectIssues('params', result.error));
    }
    if (schemas.query) {
      const result = schemas.query.safeParse(req.query);
      // Express 5 exposes req.query as a getter, so it is shadowed rather than assigned.
      if (result.success) Object.defineProperty(req, 'query', { value: result.data });
      else issues.push(...collectIssues('query', result.error));
    }
    if (schemas.body) {
      const result = schemas.body.safeParse(req.body);
      if (result.success) req.body = result.data;
      else issues.push(...collectIssues('body', result.error));
    }

    if (issues.length > 0) {
      throw new AppError(400, 'validation_failed', 'Request validation failed', { issues });
    }
    next();
  };
}
