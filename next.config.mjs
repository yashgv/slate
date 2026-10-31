/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  // A self-contained server bundle (.next/standalone) for the Docker image:
  // no node_modules install at runtime, a fraction of the memory and disk.
  output: "standalone",
  // Pages that moved when the app was organised around its six experiences.
  async redirects() {
    return [
      { source: "/app/explore", destination: "/app/lab/expressions", permanent: true },
      { source: "/app/library", destination: "/app/studio", permanent: false },
    ];
  },
  async headers() {
    const common = [
      { key: "X-Content-Type-Options", value: "nosniff" },
      { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
      { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(), interest-cohort=()" },
      ...(process.env.NODE_ENV === "production" && process.env.HSTS !== "off"
        ? [{ key: "Strict-Transport-Security", value: "max-age=31536000; includeSubDomains" }]
        : []),
    ];
    return [
      // The Content-Security-Policy (with frame-ancestors) is set per request in middleware.ts.
      // Every page may be framed only by Slate itself, except embeds (public data, no account actions).
      { source: "/((?!embed/).*)", headers: [...common, { key: "X-Frame-Options", value: "SAMEORIGIN" }] },
      { source: "/embed/:path*", headers: common },
      // Media and private API answers are never cached by shared proxies.
      { source: "/api/:path*", headers: [{ key: "Cache-Control", value: "private, no-store" }] },
    ];
  },
};

export default nextConfig;
