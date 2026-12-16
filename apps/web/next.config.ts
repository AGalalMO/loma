import type { NextConfig } from 'next';

/** Where the Nest API listens. The browser never calls it directly: `/api` is proxied below. */
const apiUrl = process.env.API_URL ?? 'http://localhost:4000';

const nextConfig: NextConfig = {
  cacheComponents: true,
  partialPrefetching: true,
  // The shared package is TypeScript built to dist; transpile it like app code.
  transpilePackages: ['@hrms/shared'],
  turbopack: {
    rules: {
      '*.css': {
        loaders: ['@tailwindcss/turbopack'],
        as: '*.css',
      },
    },
  },
  // Same origin for the browser: the session cookie is first-party and CSRF checks see same-origin.
  async rewrites() {
    return [{ source: '/api/:path*', destination: `${apiUrl}/api/:path*` }];
  },
};

export default nextConfig;
