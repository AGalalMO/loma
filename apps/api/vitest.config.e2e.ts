import { loadEnv } from 'vite';
import { defineConfig } from 'vitest/config';

export default defineConfig(({ mode }) => ({
  resolve: { tsconfigPaths: true },
  test: {
    globals: true,
    root: './',
    include: ['**/*.e2e-spec.ts'],
    // The e2e tests run against the local database, configured in .env like the app.
    // supertest's cookie jar never sends a Secure cookie over plain HTTP (browsers do on
    // localhost), so the tests use a non-Secure session cookie.
    env: { ...loadEnv(mode, process.cwd(), ''), COOKIE_SECURE: 'false' },
    // One app, one database: files run one after another.
    fileParallelism: false,
    testTimeout: 20_000,
  },
}));
