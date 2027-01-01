import type { MetadataRoute } from "next";

const SITE_URL = "https://acis-taupe.vercel.app";

export default function robots(): MetadataRoute.Robots {
  return {
    rules: {
      userAgent: "*",
      allow: ["/", "/login", "/signup"],
      disallow: [
        "/api/",
        "/dashboard",
        "/careers",
        "/compare",
        "/intelligence",
        "/mentor",
        "/opportunities",
        "/profile",
        "/progress",
        "/reflections",
        "/resources",
        "/roadmap",
        "/settings",
        "/skills",
        "/timeline",
        "/assessment",
        "/onboarding",
      ],
    },
    sitemap: `${SITE_URL}/sitemap.xml`,
  };
}
