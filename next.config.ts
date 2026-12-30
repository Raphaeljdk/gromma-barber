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
  // PDF.js loads its worker and font resources dynamically. Include them in the
  // serverless ERP functions; tracing the main module alone is insufficient.
  outputFileTracingIncludes: {
    "/erp/**": [
      "./node_modules/pdfjs-dist/package.json",
      "./node_modules/pdfjs-dist/legacy/build/pdf.worker.mjs",
      "./node_modules/pdfjs-dist/cmaps/**/*",
      "./node_modules/pdfjs-dist/standard_fonts/**/*",
    ],
  },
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
