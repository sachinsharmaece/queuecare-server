import { AsyncLocalStorage } from 'node:async_hooks';

// Carried through every await of a request so that log lines written deep inside a
// service, with no access to `req`, still carry the requestId. M02 adds tenantId and
// userId here once authentication resolves them.
export type RequestContext = {
  requestId: string;
};

export const requestContext = new AsyncLocalStorage<RequestContext>();
