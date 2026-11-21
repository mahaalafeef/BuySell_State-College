import type { MetadataRoute } from "next";
import { SITE_NAME } from "@/lib/config";

// Makes the site installable as an app ("Add to Home Screen"). Served at /manifest.webmanifest.
export default function manifest(): MetadataRoute.Manifest {
  const shortName = process.env.NEXT_PUBLIC_SITE_SHORT_NAME || SITE_NAME.split(" ").slice(0, 2).join(" ");
  return {
    name: SITE_NAME,
    short_name: shortName,
    description: "Items for sale and housing in State College and neighboring areas, listed by the people offering them.",
    id: "/",
    start_url: "/",
    scope: "/",
    display: "standalone",
    orientation: "portrait",
    background_color: "#EEF2F6",
    theme_color: "#2B5D8C",
    categories: ["shopping", "lifestyle"],
    icons: [
      { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/icons/icon-maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
    shortcuts: [
      { name: "Quick post with AI", short_name: "Quick post", url: "/sell/ai" },
      { name: "Housing", short_name: "Housing", url: "/housing" },
      { name: "My listings", short_name: "My listings", url: "/manage" },
    ],
  };
}
