import type { Metadata, Viewport } from "next";
import { Inter } from "next/font/google";
import { GeistSans } from "geist/font/sans";
import "generative-loaders/styles.css";
import "./globals.css";

const inter = Inter({ subsets: ["latin", "latin-ext"], variable: "--font-inter", display: "swap" });

const host = process.env.VERCEL_PROJECT_PRODUCTION_URL;
const title = "Akara Spot admin";
const description = "Log orders from WhatsApp, walk-ins and markets, track every delivery run, and see revenue, expenses and what markets still owe Akara Spot.";

export const metadata: Metadata = {
  metadataBase: new URL(host ? `https://${host}` : "http://localhost:3000"),
  title: { default: title, template: "%s · Akara Spot" },
  description,
  applicationName: "Akara Spot",
  openGraph: { type: "website", siteName: "Akara Spot", title, description, url: "/", locale: "en_NG" },
  twitter: { card: "summary_large_image", title, description },
  appleWebApp: { capable: true, title: "Akara Spot", statusBarStyle: "default" },
  formatDetection: { telephone: false },
  // A private admin: links still show a preview, but search engines leave it out.
  robots: { index: false, follow: false },
};
export const viewport: Viewport = { width: "device-width", initialScale: 1, viewportFit: "cover", themeColor: [{ media: "(prefers-color-scheme: light)", color: "#f2f1f0" }, { media: "(prefers-color-scheme: dark)", color: "#131110" }] };

// Sets the theme before first paint. Follows the device unless someone picked one.
const theme = `(function(){try{var t=localStorage.getItem("akara-theme");var d=t==="dark"||(t!=="light"&&matchMedia("(prefers-color-scheme: dark)").matches);document.documentElement.dataset.theme=d?"dark":"light"}catch(e){}})()`;

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${inter.variable} ${GeistSans.variable}`} suppressHydrationWarning>
      <head><script dangerouslySetInnerHTML={{ __html: theme }} /></head>
      <body>{children}</body>
    </html>
  );
}
