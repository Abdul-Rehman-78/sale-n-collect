import type { MetadataRoute } from "next";
import { getSiteUrl } from "@/lib/site";

export default function robots(): MetadataRoute.Robots {
  return {
    rules: {
      userAgent: "*",
      allow: ["/$", "/login", "/privacy", "/terms"],
      disallow: ["/", "/welcome"],
    },
    sitemap: `${getSiteUrl()}/sitemap.xml`,
  };
}
