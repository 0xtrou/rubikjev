import type { MetadataRoute } from "next";
import { BASE_PATH } from "@/lib/site";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Jev Solves The Cube",
    short_name: "JevCube",
    description:
      "Scramble a Rubik's cube like a menace and watch Jev, the in-house AI solver, judge and solve it live — meme tiers, XP, badges and token-metered runs.",
    start_url: `${BASE_PATH}/`,
    scope: `${BASE_PATH}/`,
    display: "standalone",
    background_color: "#0a0a12",
    theme_color: "#0a0a12",
    icons: [
      {
        src: `${BASE_PATH}/icon.svg`,
        sizes: "any",
        type: "image/svg+xml",
        purpose: "any",
      },
    ],
  };
}
