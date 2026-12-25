import type { Metadata } from "next";
import localFont from "next/font/local";
import type { ReactNode } from "react";

import { Toaster } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";

import "./globals.css";

// The font files come from npm packages, so the build needs no network access.
const merriweatherHeading = localFont({
  src: [
    { path: "../../node_modules/@fontsource/merriweather/files/merriweather-latin-400-normal.woff2", weight: "400" },
    { path: "../../node_modules/@fontsource/merriweather/files/merriweather-latin-700-normal.woff2", weight: "700" },
  ],
  variable: "--font-merriweather",
});

const notoSans = localFont({
  src: "../../node_modules/@fontsource-variable/noto-sans/files/noto-sans-latin-wght-normal.woff2",
  variable: "--font-noto-sans",
  weight: "100 900",
});

export const metadata: Metadata = {
  title: "Hedonix",
  description: "Explainable house price estimates from a description in plain language.",
};

export default function RootLayout({ children }: Readonly<{ children: ReactNode }>) {
  return (
    <html lang="en" className={cn("font-sans", notoSans.variable, merriweatherHeading.variable)}>
      <body className="antialiased">
        <TooltipProvider>
          {children}
          <Toaster />
        </TooltipProvider>
      </body>
    </html>
  );
}
