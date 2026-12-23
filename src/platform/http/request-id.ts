import { randomUUID } from 'node:crypto';
import type { RequestHandler } from 'express';
import { requestContext } from '../logging/request-context.js';

// Accept an upstream id so one request can be followed from Caddy into the logs, but only
// a short safe token: the value is echoed into every log line and a response header.
const INBOUND_REQUEST_ID = /^[A-Za-z0-9-]{8,64}$/;

export const requestId: RequestHandler = (req, res, next) => {
  const inbound = req.get('x-request-id');
  const id = inbound && INBOUND_REQUEST_ID.test(inbound) ? inbound : randomUUID();
  res.setHeader('x-request-id', id);
  requestContext.run({ requestId: id }, next);
};
