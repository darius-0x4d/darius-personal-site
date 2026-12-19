/** @type {import('next').NextConfig} */
const nextConfig = {
  images: {
    formats: ["image/avif", "image/webp"],
    // Twitter Profile Picture
    remotePatterns: [
      {
        protocol: "https",
        hostname: "pbs.twimg.com",
        pathname: "/**",
      },
      {
        protocol: "https",
        hostname: "cdn.sanity.io",
        port: "",
        pathname: "/images/**",
      },
    ],
  },
  // The OG image route reads its fonts from disk; ship them with that function.
  outputFileTracingIncludes: {
    "/blog/og/[slug]": ["./public/fonts/**"],
  },
  headers() {
    return [
      {
        source: "/(.*)",
        headers: securityHeaders,
      },
      // Site CSP everywhere except the embedded Sanity Studio...
      {
        source: "/",
        headers: [cspHeader(ContentSecurityPolicy)],
      },
      {
        source: "/:path((?!(?:studio|local-studio)(?:/|$)).*)",
        headers: [cspHeader(ContentSecurityPolicy)],
      },
      // ...which also loads its bridge script and fonts from Sanity's CDNs.
      {
        source: "/:path(studio|local-studio)/:rest*",
        headers: [cspHeader(StudioContentSecurityPolicy)],
      },
    ];
  },
};

// https://nextjs.org/docs/advanced-features/security-headers
const ContentSecurityPolicy = `
    default-src 'self' vercel.live;
    script-src 'self' 'unsafe-eval' 'unsafe-inline' cdn.vercel-insights.com vercel.live;
    style-src 'self' 'unsafe-inline';
    img-src * blob: data:;
    media-src 'none';
    connect-src *;
    font-src 'self';
`;

const StudioContentSecurityPolicy = ContentSecurityPolicy.replace(
  "script-src 'self'",
  "script-src 'self' core.sanity-cdn.com"
).replace("font-src 'self'", "font-src 'self' design-system-static.sanity.io");

function cspHeader(policy) {
  return {
    key: "Content-Security-Policy",
    value: policy.replace(/\n/g, ""),
  };
}

const securityHeaders = [
  // https://developer.mozilla.org/en-US/docs/Web/HTTP/Headers/Referrer-Policy
  {
    key: "Referrer-Policy",
    value: "origin-when-cross-origin",
  },
  // https://developer.mozilla.org/en-US/docs/Web/HTTP/Headers/X-Frame-Options
  {
    key: "X-Frame-Options",
    value: "DENY",
  },
  // https://developer.mozilla.org/en-US/docs/Web/HTTP/Headers/X-Content-Type-Options
  {
    key: "X-Content-Type-Options",
    value: "nosniff",
  },
  // https://developer.mozilla.org/en-US/docs/Web/HTTP/Headers/X-DNS-Prefetch-Control
  {
    key: "X-DNS-Prefetch-Control",
    value: "on",
  },
  // https://developer.mozilla.org/en-US/docs/Web/HTTP/Headers/Strict-Transport-Security
  {
    key: "Strict-Transport-Security",
    value: "max-age=31536000; includeSubDomains; preload",
  },
  // https://developer.mozilla.org/en-US/docs/Web/HTTP/Headers/Feature-Policy
  {
    key: "Permissions-Policy",
    value: "camera=(), microphone=(), geolocation=()",
  },
];

module.exports = nextConfig;
