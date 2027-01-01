import type { Metadata, Viewport } from "next";
import Script from "next/script";
import type { ReactNode } from "react";
import "@fontsource-variable/fraunces";
import "@fontsource-variable/inter";
import "./globals.css";
import { Providers } from "@/components/Providers";

const isVercel = process.env.VERCEL === "1";

export const metadata: Metadata = {
  metadataBase: new URL("https://acis-taupe.vercel.app"),
  title: { default: "ACIS · Don't just choose a career. Build one.", template: "%s · ACIS" },
  description: "ACIS is an adaptive career mentor for students in India. It keeps learning about you over time, explains every suggestion, and never pushes a choice.",
  openGraph: {
    title: "ACIS · Don't just choose a career. Build one.",
    description: "An adaptive career mentor for students in India that keeps learning about you over time and explains every suggestion.",
    url: "https://acis-taupe.vercel.app",
    siteName: "ACIS",
    locale: "en_IN",
    type: "website",
  },
};
export const viewport: Viewport = { themeColor: "#F6F2EA", width: "device-width", initialScale: 1 };

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en-IN">
      <body>
        <Providers>{children}</Providers>
        {isVercel && (
          <>
            <Script id="vercel-analytics-queue" strategy="afterInteractive">
              {"window.va=window.va||function(){(window.vaq=window.vaq||[]).push(arguments);};"}
            </Script>
            <Script src="/_vercel/insights/script.js" strategy="afterInteractive" />
          </>
        )}
      </body>
    </html>
  );
}
