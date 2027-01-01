import type { MetadataRoute } from "next";

const SITE = "https://streetcodenyc.angelovasquez.net";
export default function sitemap(): MetadataRoute.Sitemap {
  return ["/", "/subway", "/commutes", "/algorithms", "/lab/index.html"].map(
    (path) => ({
      url: SITE + path,
      changeFrequency: "weekly",
    }),
  );
}
