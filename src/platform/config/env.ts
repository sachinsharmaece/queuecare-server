import { z } from 'zod';

const secret = z.string().min(32, 'must be at least 32 characters');

// Intl.supportedValuesOf('timeZone') lists only ICU canonical names, which spell India's
// zone 'Asia/Calcutta' and would reject 'Asia/Kolkata'. DateTimeFormat accepts aliases.
function isTimeZone(value: string): boolean {
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: value });
    return true;
  } catch {
    return false;
  }
}

const timeZone = z.string().refine(isTimeZone, 'must be an IANA time zone such as Asia/Kolkata');

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().positive().default(4000),
  MONGO_URL: z.url({ protocol: /^mongodb(\+srv)?$/ }),
  REDIS_URL: z.url({ protocol: /^rediss?$/ }),
  JWT_ACCESS_SECRET: secret,
  JWT_REFRESH_SECRET: secret,
  PATIENT_TOKEN_SECRET: secret,
  TENANT_DEFAULT_TZ: timeZone.default('Asia/Kolkata'),
  WHATSAPP_PROVIDER: z.enum(['mock', 'cloud_api']).default('mock'),
  // Billing is not built yet; the billing module will require these when it is.
  RAZORPAY_KEY_ID: z.string().optional(),
  RAZORPAY_KEY_SECRET: z.string().optional(),
  SENTRY_DSN: z.url().optional(),
});

export type Env = z.infer<typeof envSchema>;

export class ConfigError extends Error {
  constructor(readonly problems: string[]) {
    super(
      [
        'Invalid environment configuration:',
        ...problems.map((problem) => `  - ${problem}`),
        'Set these in .env (see .env.example) or in the container environment.',
      ].join('\n'),
    );
    this.name = 'ConfigError';
  }
}

export function parseEnv(source: Record<string, string | undefined>): Env {
  // Empty strings come from `KEY=` lines in .env. Treating them as unset makes optional
  // values undefined and required ones report "not set" rather than a format error.
  const normalised = Object.fromEntries(
    Object.entries(source).map(([key, value]) => [key, value === '' ? undefined : value]),
  );
  const result = envSchema.safeParse(normalised);
  if (result.success) return result.data;

  const problems = result.error.issues.map((issue) => {
    const name = issue.path.join('.');
    const isMissing = normalised[name] === undefined;
    return isMissing ? `${name}: required but not set` : `${name}: ${issue.message}`;
  });
  throw new ConfigError(problems);
}
