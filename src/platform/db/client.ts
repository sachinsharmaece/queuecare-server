import { MongoClient, type Db } from 'mongodb';

let client: MongoClient | undefined;

export async function connectClient(url: string): Promise<void> {
  // A short selection timeout fails boot quickly when Mongo is absent, and stops a
  // request hanging for the driver's 30s default during an outage.
  client = new MongoClient(url, { serverSelectionTimeoutMS: 5000, appName: 'queuecare' });
  await client.connect();
}

export async function closeClient(): Promise<void> {
  await client?.close();
  client = undefined;
}

export function db(): Db {
  if (!client) throw new Error('MongoDB is not connected: connectMongo() must run at boot');
  return client.db();
}
