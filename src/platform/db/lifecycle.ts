import { closeClient, connectClient, db } from './client.js';

// Entrypoints need to open, check and close the connection without being handed a raw
// handle, which client.ts and collections.ts would give them (CLAUDE.md R01).

export async function connectMongo(url: string): Promise<void> {
  await connectClient(url);
}

export async function pingMongo(): Promise<void> {
  await db().command({ ping: 1 });
}

export async function closeMongo(): Promise<void> {
  await closeClient();
}
