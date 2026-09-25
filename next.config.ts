import type { NextConfig } from "next";

/**
 * V-Rack runs as a single self-hosted container, so the output is the Next
 * standalone bundle and every header below is set here rather than relying on a
 * reverse proxy the hoster may or may not have configured.
 */
const isDev = process.env.NODE_ENV !== "production";

/**
 * React's development build uses eval() for things like reconstructing stack
 * traces across environments, so the dev CSP has to allow it. Production never
 * does, and the header below reflects that.
 */
const scriptSrc = isDev
  ? "script-src 'self' 'unsafe-inline' 'unsafe-eval'"
  : "script-src 'self' 'unsafe-inline'";

const securityHeaders = [
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "X-Frame-Options", value: "SAMEORIGIN" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "X-DNS-Prefetch-Control", value: "off" },
  {
    key: "Permissions-Policy",
    value: "camera=(), microphone=(), geolocation=(), interest-cohort=()",
  },
  {
    // No CDN, no external fonts, no third-party anything: the policy can be
    // this tight precisely because the app is standalone. `unsafe-inline` for
    // scripts is the one concession — Next inlines its hydration payload, and
    // replacing it with nonces would mean giving up static rendering for every
    // page. Worth revisiting if this ever serves untrusted content.
    key: "Content-Security-Policy",
    value: [
      "default-src 'self'",
      scriptSrc,
      "style-src 'self' 'unsafe-inline'",
      "img-src 'self' data: blob:",
      "font-src 'self'",
      "connect-src 'self'",
      "object-src 'none'",
      "base-uri 'self'",
      "form-action 'self'",
      "frame-ancestors 'self'",
    ].join("; "),
  },
];

const nextConfig: NextConfig = {
  /**
   * Standalone output is what the container ships: a self-contained server
   * bundle with only the traced dependencies. It is opt-in because `next start`
   * does not serve a standalone build, and the bare-metal instructions in the
   * README use `next start`. The Dockerfile sets this.
   */
  output: process.env.BUILD_STANDALONE === "true" ? "standalone" : undefined,
  // Allows hosting behind a reverse proxy at e.g. https://home.example/vrack
  basePath: process.env.VRACK_BASE_PATH || undefined,

  /**
   * Only ever set by the e2e suite, which runs a `next dev` server of its own.
   * A dev server locks its own build directory, so without this the suite would
   * refuse to start whenever someone had `npm run dev` open — and the two would
   * otherwise be overwriting each other's build output besides.
   */
  distDir: process.env.NEXT_DIST_DIR || undefined,
  poweredByHeader: false,
  serverExternalPackages: ["better-sqlite3"],

  /**
   * Restoring a backup posts the whole lab file to a Server Action, and that
   * file carries the uploaded images. The framework default is 1MB, which a
   * single rack photo clears on its own — `importLab` already accepts 20MB of
   * JSON, so the transport has to agree. Nothing else here posts anything large:
   * uploads go to a route handler, which this does not affect.
   */
  experimental: {
    serverActions: { bodySizeLimit: "24mb" },
  },

  /**
   * Migrations are read from disk at boot, and that dynamic `path.join` makes
   * the tracer give up and pull in the entire project directory. Left alone it
   * copies `data/` — the live database and the session secret — into the build
   * output, which must never ship. These exclusions keep the standalone bundle
   * to the application itself.
   */
  outputFileTracingExcludes: {
    "*": [
      "./data/**",
      "./.git/**",
      "./.github/**",
      "./tests/**",
      "./playwright-report/**",
      "./test-results/**",
      "./scripts/**",
      "./*.md",
      "./Dockerfile",
      "./docker-compose.yml",
    ],
  },

  /**
   * The catalogue is read from disk for the same reason, and the tracer cannot
   * see through the directory walk to know which files it will want. Naming
   * them keeps the palette populated in a standalone build.
   */
  outputFileTracingIncludes: {
    "*": ["./catalog/**/*.json"],
  },

  async headers() {
    return [
      { source: "/:path*", headers: securityHeaders },
      {
        source: "/admin/:path*",
        headers: [{ key: "X-Robots-Tag", value: "noindex, nofollow" }],
      },
    ];
  },
};

export default nextConfig;
