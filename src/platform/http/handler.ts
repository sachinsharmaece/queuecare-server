import type { Request, RequestHandler, Response } from 'express';

// Wide enough to admit a ValidatedRequest, whose params and query are parsed types rather
// than Express's string dictionaries.
type AnyRequest = Request<object, unknown, unknown, object>;

// Controllers return their response body instead of calling res.json, which keeps them
// testable as plain functions. A thrown error reaches the error middleware through
// Express 5's native promise handling. Set a non-200 status with res.status() before
// returning; returning undefined sends 204.
export function handler<Req extends AnyRequest, Result>(
  controller: (req: Req, res: Response) => Promise<Result> | Result,
): RequestHandler {
  return async (req, res) => {
    // Req is narrower than Request only when validate() ran first on this route.
    const result = await controller(req as Req, res);
    if (result === undefined) {
      res.status(204).end();
      return;
    }
    res.json(result);
  };
}
