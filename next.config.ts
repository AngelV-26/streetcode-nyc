import type { NextConfig } from "next";

// Security headers. A full script Content-Security-Policy would need nonces
// for Next's inline bootstrap scripts, so this sets the directives that are
// safe without them: no framing, no plugins, and a locked-down base URI.
const securityHeaders = [
  {
    key: "Content-Security-Policy",
    value: "frame-ancestors 'none'; object-src 'none'; base-uri 'self'",
  },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  {
    key: "Permissions-Policy",
    value: "geolocation=(self), camera=(), microphone=(), payment=()",
  },
  { key: "X-Frame-Options", value: "DENY" },
  {
    key: "Strict-Transport-Security",
    value: "max-age=31536000; includeSubDomains",
  },
];

const nextConfig: NextConfig = {
  output: "standalone",
  serverExternalPackages: ["mysql2"],
  // Hostinger runs the scheduler from the deployed standalone directory.
  // Include only its source and schema; never copy environment files.
  outputFileTracingIncludes: {
    "/api/internal/monitor": [
      "./scripts/monitor-commutes.mjs",
      "./scripts/migrate-commutes.mjs",
      "./scripts/verify-mysql.mjs",
      "./tests/mysql-store.integration.test.js",
      "./lib/commutes/store.js",
      "./lib/commutes/mysql-store.js",
      "./migrations/001_commutes*.sql",
    ],
  },
  poweredByHeader: false,
  devIndicators: false,
  async headers() {
    return [{ source: "/:path*", headers: securityHeaders }];
  },
};

export default nextConfig;
