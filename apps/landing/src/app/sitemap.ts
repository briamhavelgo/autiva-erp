import type { MetadataRoute } from "next";

const landingUrl = process.env.NEXT_PUBLIC_LANDING_URL ?? "http://localhost:3000";

export default function sitemap(): MetadataRoute.Sitemap {
  return [
    { url: landingUrl, changeFrequency: "weekly", priority: 1 },
    { url: `${landingUrl}/contacto`, changeFrequency: "monthly", priority: 0.8 },
    { url: `${landingUrl}/login`, changeFrequency: "yearly", priority: 0.3 }
  ];
}
