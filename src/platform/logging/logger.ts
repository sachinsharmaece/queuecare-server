import { pino, type LoggerOptions } from 'pino';
import { config } from '../config/config.js';
import { redactPii } from './redact.js';
import { requestContext } from './request-context.js';

const LEVEL_BY_ENV = {
  development: 'debug',
  test: 'silent',
  production: 'info',
} as const;

const options: LoggerOptions = {
  level: LEVEL_BY_ENV[config.NODE_ENV],
  mixin: () => requestContext.getStore() ?? {},
  formatters: {
    log: (object) => redactPii(object) as Record<string, unknown>,
    bindings: (bindings) => redactPii(bindings) as Record<string, unknown>,
  },
};

export const logger =
  config.NODE_ENV === 'development'
    ? pino({ ...options, transport: { target: 'pino-pretty' } })
    : pino(options);
