import { existsSync } from 'node:fs';
import { ConfigError, parseEnv, type Env } from './env.js';

function loadConfig(): Env {
  // Containers receive their environment from compose; .env is for local development.
  // loadEnvFile never overrides a variable that is already set.
  if (existsSync('.env')) process.loadEnvFile('.env');

  try {
    return parseEnv(process.env);
  } catch (error) {
    if (!(error instanceof ConfigError)) throw error;
    // The logger is configured from this module, so it cannot report on it.
    process.stderr.write(`${error.message}\n`);
    process.exit(1);
  }
}

export const config = loadConfig();
