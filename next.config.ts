import type { NextConfig } from "next";
import { BASE_PATH } from "./src/lib/site";

const nextConfig: NextConfig = {
  // Served at https://opensource.solo.engineer/rubikjev (Vercel rewrite from the opensource.solo.engineer index project).
  basePath: BASE_PATH,
};

export default nextConfig;
