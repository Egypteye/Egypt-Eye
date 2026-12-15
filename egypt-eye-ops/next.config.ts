import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  poweredByHeader: false,
  // This app lives in a sub-folder of a repository that also holds the
  // website; pin the build to this folder so it never picks up the other one.
  turbopack: { root: process.cwd() },
  // The booking PDFs read their fonts from ./fonts at run time; make sure a
  // deployed build ships them with that route.
  outputFileTracingIncludes: { "/bookings/[ref]/pdf/[kind]": ["./fonts/**/*"] },
  // "Clients" became "Customers": old bookmarks and links keep working.
  async redirects() {
    return [
      { source: "/clients", destination: "/customers", permanent: false },
      { source: "/clients/new", destination: "/customers/new", permanent: false },
      { source: "/clients/:id", destination: "/customers/:id", permanent: false },
    ];
  },
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "X-Frame-Options", value: "DENY" },
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains" },
          { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(), payment=(), usb=()" },
          { key: "X-Robots-Tag", value: "noindex, nofollow" },
        ],
      },
    ];
  },
};

export default nextConfig;
