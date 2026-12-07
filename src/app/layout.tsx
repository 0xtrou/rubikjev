import type { Metadata, Viewport } from "next";
import { Amatic_SC, Geist_Mono, Nunito } from "next/font/google";
import { Toaster } from "@/components/ui/sonner";
import PostHogInit from "@/components/PostHogInit";
import { SITE_URL } from "@/lib/site";
import "./globals.css";

// Font combo from bruno-simon.com: Amatic SC for the game-y display text,
// Nunito for UI, Geist Mono for bench numbers.
const nunito = Nunito({
  variable: "--font-sans",
  subsets: ["latin"],
});

const amatic = Amatic_SC({
  weight: ["400", "700"],
  variable: "--font-display",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

const SITE_NAME = "Jev Solves The Cube";
const BASE_URL = SITE_URL;
const DESCRIPTION =
  "Scramble a Rubik's cube like a menace and watch Jev, the in-house AI solver, judge and solve it live — meme tiers, difficulty stars, XP, badges and token-metered runs.";

export const metadata: Metadata = {
  metadataBase: new URL(BASE_URL),
  title: {
    default: `${SITE_NAME} — AI-Gamified Rubik's Cube Challenge`,
    template: `%s · ${SITE_NAME}`,
  },
  description: DESCRIPTION,
  applicationName: SITE_NAME,
  keywords: [
    "Rubik's cube",
    "cube solver",
    "AI game",
    "Jev",
    "AI solver",
    "three.js",
    "scramble",
    "speedcube",
    "gamification",
  ],
  authors: [{ name: "Trou · 0xtrou", url: "https://github.com/0xtrou" }],
  creator: "Trou · 0xtrou",
  category: "games",
  alternates: { canonical: BASE_URL },
  openGraph: {
    type: "website",
    url: BASE_URL,
    siteName: SITE_NAME,
    title: `${SITE_NAME} — AI-Gamified Rubik's Cube Challenge`,
    description: DESCRIPTION,
    locale: "en_US",
    images: [
      {
        url: "/opengraph-image",
        width: 1200,
        height: 630,
        alt: "Jev Solves The Cube — scramble the cube, let the AI solver Jev judge and solve it",
      },
    ],
  },
  twitter: {
    card: "summary_large_image",
    site: "@_solo_engineer",
    creator: "@_trou3",
    title: `${SITE_NAME} — AI-Gamified Rubik's Cube Challenge`,
    description: DESCRIPTION,
    images: ["/opengraph-image"],
  },
  robots: {
    index: true,
    follow: true,
    googleBot: {
      index: true,
      follow: true,
      "max-image-preview": "large",
      "max-snippet": -1,
    },
  },
  referrer: "origin-when-cross-origin",
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: "#0a0a12",
};

const jsonLd = {
  "@context": "https://schema.org",
  "@type": "WebApplication",
  name: SITE_NAME,
  url: BASE_URL,
  applicationCategory: "GameApplication",
  operatingSystem: "Web",
  browserRequirements: "Requires WebGL",
  description: DESCRIPTION,
  offers: { "@type": "Offer", price: "0", priceCurrency: "USD" },
  isAccessibleForFree: true,
  author: {
    "@type": "Person",
    name: "Trou · 0xtrou",
    url: "https://github.com/0xtrou",
    sameAs: ["https://github.com/0xtrou", "https://x.com/_trou3"],
  },
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="en"
      className={`dark ${nunito.variable} ${amatic.variable} ${geistMono.variable} h-full antialiased`}
    >
      <body className="min-h-full flex flex-col bg-[#0a0a12]">
        {children}
        <Toaster position="bottom-center" richColors />
        <PostHogInit />
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }}
        />
      </body>
    </html>
  );
}
