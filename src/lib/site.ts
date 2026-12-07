// Where the app lives. Served under a path on the shared open-source host,
// so every absolute URL (links, API calls, metadata, manifest) is derived
// from these two values. next.config.ts reads BASE_PATH for `basePath`.
export const BASE_PATH = "/rubikjev";
export const SITE_URL = `https://opensource.solo.engineer${BASE_PATH}`;
