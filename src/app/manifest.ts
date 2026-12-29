import type { MetadataRoute } from "next";

/** Lets staff add the admin to a phone's home screen. */
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Akara Spot admin",
    short_name: "Akara Spot",
    description: "Orders, deliveries and accounts for Akara Spot",
    start_url: "/",
    display: "standalone",
    background_color: "#f2f1f0",
    theme_color: "#74290f",
    icons: [
      { src: "/brand/icon-192.png", sizes: "192x192", type: "image/png" },
      { src: "/brand/icon-512.png", sizes: "512x512", type: "image/png" },
      { src: "/brand/icon-maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
