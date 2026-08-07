import type { MetadataRoute } from "next";

const landingUrl = process.env.NEXT_PUBLIC_LANDING_URL ?? "http://localhost:3000";

export default function robots(): MetadataRoute.Robots {
  return {
    rules: [
      { userAgent: "*", allow: "/", disallow: ["/admin", "/unauthorized"] }
    ],
    sitemap: `${landingUrl}/sitemap.xml`
  };
}
