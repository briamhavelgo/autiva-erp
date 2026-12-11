import type { NextConfig } from "next";

const securityHeaders = [
  { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains; preload" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(), payment=()" },
  { key: "Cross-Origin-Opener-Policy", value: "same-origin" },
  { key: "X-DNS-Prefetch-Control", value: "off" }
];

const nextConfig: NextConfig = {
  poweredByHeader: false,
  serverExternalPackages: ["pdfkit"],
  experimental: {
    serverActions: {
      bodySizeLimit: "11mb"
    }
  },
  outputFileTracingIncludes: {
    "/api/sales/[orderId]/documents/[code]/pdf": [
      "../../node_modules/.pnpm/pdfkit@*/node_modules/pdfkit/js/standard-fonts/**",
      "../../node_modules/.pnpm/pdfkit@*/node_modules/pdfkit/js/data/**"
    ],
    "/api/accounting/reports/export": [
      "../../node_modules/.pnpm/pdfkit@*/node_modules/pdfkit/js/standard-fonts/**",
      "../../node_modules/.pnpm/pdfkit@*/node_modules/pdfkit/js/data/**"
    ],
    "/api/invoices/[id]/pdf": [
      "../../node_modules/.pnpm/pdfkit@*/node_modules/pdfkit/js/standard-fonts/**",
      "../../node_modules/.pnpm/pdfkit@*/node_modules/pdfkit/js/data/**"
    ],
    "/api/contracts/[orderId]/pdf": [
      "../../node_modules/.pnpm/pdfkit@*/node_modules/pdfkit/js/standard-fonts/**",
      "../../node_modules/.pnpm/pdfkit@*/node_modules/pdfkit/js/data/**"
    ],
    "/api/conduces/[id]/pdf": [
      "../../node_modules/.pnpm/pdfkit@*/node_modules/pdfkit/js/standard-fonts/**",
      "../../node_modules/.pnpm/pdfkit@*/node_modules/pdfkit/js/data/**"
    ],
    "/api/ncf/606/retentions/[id]": [
      "../../node_modules/.pnpm/pdfkit@*/node_modules/pdfkit/js/standard-fonts/**",
      "../../node_modules/.pnpm/pdfkit@*/node_modules/pdfkit/js/data/**"
    ]
  },
  transpilePackages: ["@autiva/ui", "@autiva/database", "@autiva/auth"],
  images: {
    remotePatterns: [
      { protocol: "https", hostname: "*.supabase.co", pathname: "/storage/v1/object/public/**" },
      { protocol: "http", hostname: "127.0.0.1", port: "54321", pathname: "/storage/v1/object/public/**" },
      { protocol: "http", hostname: "localhost", port: "54321", pathname: "/storage/v1/object/public/**" }
    ]
  },
  async headers() {
    return [{ source: "/(.*)", headers: securityHeaders }];
  },
  // "NCF / Facturación" se separó en Facturación (/facturacion) e Impuestos (/impuestos). Las direcciones anteriores
  // siguen funcionando para enlaces guardados y avisos ya generados. Las rutas /api/ncf/** no cambian.
  async redirects() {
    return [
      { source: "/ncf", destination: "/facturacion", permanent: false },
      { source: "/ncf/declaraciones", destination: "/impuestos/declaraciones", permanent: false },
      { source: "/ncf/:report(606|607|608|609)/:path*", destination: "/impuestos/:report/:path*", permanent: false }
    ];
  }
};

export default nextConfig;
