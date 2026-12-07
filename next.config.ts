import type { NextConfig } from "next";
import { initOpenNextCloudflareForDev } from "@opennextjs/cloudflare";
import { BASE_PATH } from "./src/lib/site";

// `next dev` gets the wrangler.jsonc bindings through this.
initOpenNextCloudflareForDev();

const nextConfig: NextConfig = {
  // Served at https://opensource.solo.engineer/rubikjev (Cloudflare Worker route).
  basePath: BASE_PATH,
};

export default nextConfig;
