import { describe, expect, it } from 'vitest';
import { ConfigError, parseEnv } from '../src/platform/config/env.js';

const secret = 'x'.repeat(32);
const validEnv = {
  MONGO_URL: 'mongodb://localhost:27017/queuecare',
  REDIS_URL: 'redis://localhost:6379',
  JWT_ACCESS_SECRET: secret,
  JWT_REFRESH_SECRET: secret,
  PATIENT_TOKEN_SECRET: secret,
};

function problemsFor(env: Record<string, string | undefined>): string[] {
  try {
    parseEnv(env);
  } catch (error) {
    if (error instanceof ConfigError) return error.problems;
    throw error;
  }
  throw new Error('expected parseEnv to reject');
}

describe('parseEnv', () => {
  it('applies defaults for optional settings', () => {
    const env = parseEnv(validEnv);
    expect(env).toMatchObject({
      NODE_ENV: 'development',
      PORT: 4000,
      TENANT_DEFAULT_TZ: 'Asia/Kolkata',
      WHATSAPP_PROVIDER: 'mock',
    });
  });

  it('accepts Asia/Kolkata, which ICU lists only under its old name', () => {
    expect(parseEnv({ ...validEnv, TENANT_DEFAULT_TZ: 'Asia/Kolkata' }).TENANT_DEFAULT_TZ).toBe(
      'Asia/Kolkata',
    );
  });

  it('names every missing required variable, not just the first', () => {
    const problems = problemsFor({ ...validEnv, MONGO_URL: undefined, JWT_REFRESH_SECRET: '' });
    expect(problems).toEqual([
      'MONGO_URL: required but not set',
      'JWT_REFRESH_SECRET: required but not set',
    ]);
  });

  it('includes the variable names in the error message printed at boot', () => {
    const { MONGO_URL: _mongo, REDIS_URL: _redis, ...withoutUrls } = validEnv;
    expect(() => parseEnv(withoutUrls)).toThrow(/MONGO_URL[\s\S]*REDIS_URL/);
  });

  it('explains values that are present but invalid', () => {
    const problems = problemsFor({
      ...validEnv,
      PATIENT_TOKEN_SECRET: 'short',
      TENANT_DEFAULT_TZ: 'India',
      MONGO_URL: 'http://localhost',
    });
    expect(problems).toEqual(
      expect.arrayContaining([
        'PATIENT_TOKEN_SECRET: must be at least 32 characters',
        'TENANT_DEFAULT_TZ: must be an IANA time zone such as Asia/Kolkata',
        expect.stringMatching(/^MONGO_URL: /),
      ]),
    );
  });
});
