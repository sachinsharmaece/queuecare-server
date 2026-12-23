import type { IncomingMessage, ServerResponse } from 'node:http';
import { pinoHttp } from 'pino-http';
import { logger } from '../logging/logger.js';
import { redactUrl } from '../logging/redact.js';
import { requestContext } from '../logging/request-context.js';

// Headers are left out entirely: they carry the Authorization bearer token and the
// refresh cookie. requestId comes from the logger mixin, so it is not repeated here.
export const requestLogging = pinoHttp({
  logger,
  genReqId: () => requestContext.getStore()?.requestId ?? 'unknown',
  serializers: {
    req: (req: IncomingMessage) => ({ method: req.method, url: redactUrl(req.url ?? '') }),
    res: (res: ServerResponse) => ({ statusCode: res.statusCode }),
  },
  customLogLevel: (_req, res, error) => {
    if (error || res.statusCode >= 500) return 'error';
    if (res.statusCode >= 400) return 'warn';
    return 'info';
  },
  // The container healthcheck polls every few seconds and would drown everything else.
  autoLogging: { ignore: (req) => req.url === '/healthz' },
});
