import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "StreetCode NYC",
    short_name: "StreetCode NYC",
    description:
      "NYC subway, LIRR and Metro-North departures with an interactive 3D city.",
    id: "/",
    start_url: "/",
    shortcuts: [
      {
        name: "My commutes",
        url: "/commutes",
        description: "Check your saved trips",
      },
    ],
    display: "standalone",
    background_color: "#132522",
    theme_color: "#132522",
    icons: [
      { src: "/icon-192.png", sizes: "192x192", type: "image/png" },
      { src: "/icon-512.png", sizes: "512x512", type: "image/png" },
      {
        src: "/icon-512.png",
        sizes: "512x512",
        type: "image/png",
        purpose: "maskable",
      },
    ],
  };
}
