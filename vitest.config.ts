import { defineConfig } from 'vitest/config';

const testSecret = 'test-secret-not-for-any-real-environment';

export default defineConfig({
  test: {
    include: ['tests/**/*.spec.ts'],
    environment: 'node',
    // Set here rather than inline in the npm script: inline env vars do not work in
    // PowerShell. These take precedence over a developer's .env.
    env: {
      NODE_ENV: 'test',
      MONGO_URL: 'mongodb://localhost:27017/queuecare-test',
      REDIS_URL: 'redis://localhost:6379',
      JWT_ACCESS_SECRET: testSecret,
      JWT_REFRESH_SECRET: testSecret,
      PATIENT_TOKEN_SECRET: testSecret,
    },
  },
});
