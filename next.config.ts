import type { NextConfig } from "next";

const securityHeaders = [
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "X-Frame-Options", value: "SAMEORIGIN" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
  { key: "Cross-Origin-Opener-Policy", value: "same-origin" },
];

const nextConfig: NextConfig = {
  poweredByHeader: false,
  serverExternalPackages: ["pdfjs-dist"],
  experimental: { serverActions: { bodySizeLimit: "8mb" } },
  async headers() {
    return [
      {
        source: "/:path*",
        headers: securityHeaders,
      },
      { source: "/erp/:path*", headers: [{key:"Permissions-Policy",value:"camera=(), microphone=(self), geolocation=()"}] },
      // Embedded Signup uses a Meta-owned popup and verified postMessage events.
      // Keep strict COOP everywhere unless the commercial approval gate is enabled.
      ...(process.env.META_EMBEDDED_SIGNUP_APPROVED === "true" ? [{
        source: "/erp/:tenant/gromma-ia",
        headers: [{ key: "Cross-Origin-Opener-Policy", value: "same-origin-allow-popups" }],
      }] : []),
    ];
  },
};

export default nextConfig;
