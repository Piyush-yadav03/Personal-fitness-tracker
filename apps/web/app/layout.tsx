import "@fontsource/poppins/400.css";
import "@fontsource/poppins/500.css";
import "@fontsource/poppins/600.css";
import "@fontsource/poppins/700.css";
import "./globals.css";

import type { Metadata, Viewport } from "next";

import { InlineScript } from "@/components/inline-script";
import { Providers } from "@/components/providers";
import { ServiceWorkerRegistration } from "@/components/service-worker";
import { themeInitScript } from "@/lib/theme";

export const metadata: Metadata = {
  title: { default: "AthleteOS — Train with clarity", template: "%s · AthleteOS" },
  description: "A personalized operating system for training, nutrition, habits and progress.",
  manifest: "/manifest.webmanifest",
};

export const viewport: Viewport = {
  colorScheme: "dark light",
  themeColor: [
    { media: "(prefers-color-scheme: dark)", color: "#08090d" },
    { media: "(prefers-color-scheme: light)", color: "#f5f6f8" },
  ],
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    // Dark is the default. The script below upgrades to the saved preference
    // during HTML parsing, so there is no flash of the wrong theme;
    // suppressHydrationWarning tells React to keep whatever the script set.
    <html lang="en" data-theme="dark" data-scroll-behavior="smooth" suppressHydrationWarning>
      <head>
        <InlineScript html={themeInitScript} />
      </head>
      <body>
        <Providers>{children}</Providers>
        <ServiceWorkerRegistration />
      </body>
    </html>
  );
}
