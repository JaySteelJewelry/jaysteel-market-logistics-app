import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "VendorScout",
    short_name: "VendorScout",
    description:
      "Autonomous vendor-market intelligence for Georgia and Florida. Verified market days and one-tap applications.",
    start_url: "/",
    scope: "/",
    display: "standalone",
    background_color: "#06080a",
    theme_color: "#06080a",
    icons: [
      { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/icons/icon-maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
