"use client";

import { useEffect } from "react";
import posthog from "posthog-js";
import { POSTHOG_APP, POSTHOG_SITE, POSTHOG_TOKEN } from "@/lib/posthog";

export default function PostHogInit() {
  useEffect(() => {
    if (posthog.__loaded) return;
    posthog.init(POSTHOG_TOKEN, {
      api_host: "https://solo.engineer/ingest",
      ui_host: "https://us.posthog.com",
      person_profiles: "identified_only",
      autocapture: true,
      capture_pageview: "history_change",
      session_recording: { maskAllInputs: true },
    });
    posthog.register({ site: POSTHOG_SITE, app: POSTHOG_APP });
    // Honour the consent banner: "Essential only" means no analytics/replay.
    try {
      if (localStorage.getItem("jev-consent-v1") === "essential") posthog.opt_out_capturing();
    } catch {
      // storage unavailable — keep defaults
    }
  }, []);
  return null;
}
