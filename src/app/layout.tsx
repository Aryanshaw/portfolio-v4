import { Analytics } from "@vercel/analytics/next";
import { SpeedInsights } from "@vercel/speed-insights/next";
import type { Metadata, Viewport } from "next";
import { IM_Fell_English, Instrument_Sans, La_Belle_Aurore, Pirata_One } from "next/font/google";
import "./globals.css";

const fell = IM_Fell_English({ variable: "--font-fell", weight: "400", style: ["normal", "italic"], subsets: ["latin"] });
const ui = Instrument_Sans({ variable: "--font-ui", subsets: ["latin"] });
const flag = Pirata_One({ variable: "--font-flag", weight: "400", subsets: ["latin"] });

const hand = La_Belle_Aurore({ variable: "--font-hand", weight: "400", subsets: ["latin"], preload: false });

export const metadata: Metadata = {
  title: "Aryan Shaw - AI engineer",
  description: "Projects, work, design, films and drawings by Aryan Shaw, an AI engineer in Bengaluru who designs what he builds.",
  metadataBase: new URL(process.env.VERCEL_PROJECT_PRODUCTION_URL ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}` : "http://localhost:3000"), // a shared link needs its picture's whole address; Vercel knows the domain, and a new one is picked up by itself
  alternates: { canonical: "./" }, // "./" is whichever page it is on
  openGraph: { type: "website", url: "./", siteName: "Aryan Shaw", locale: "en_US", title: "Aryan Shaw - AI engineer", description: "AI engineer who designs what he builds. One ship, eight islands, best with headphones." },
  twitter: { card: "summary_large_image" },
};
export const viewport: Viewport = { themeColor: "#0b1418", width: "device-width", initialScale: 1, viewportFit: "cover" };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${fell.variable} ${ui.variable} ${flag.variable} ${hand.variable} h-full antialiased`}>
      <body className="min-h-full">{children}<Analytics /><SpeedInsights /></body>
    </html>
  );
}
