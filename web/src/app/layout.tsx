import type { Metadata, Viewport } from "next";
import { Geist, Geist_Mono, Instrument_Serif } from "next/font/google";
import "./globals.css";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

const instrument = Instrument_Serif({
  variable: "--font-instrument",
  subsets: ["latin"],
  weight: "400",
  style: ["normal", "italic"],
});

export const metadata: Metadata = {
  title: {
    default: "VendorScout — autonomous market intelligence for Georgia & Florida",
    template: "%s · VendorScout",
  },
  description:
    "AI scout cells search every county in Georgia and Florida for vendor market days, verify them against the organizer, and file your applications with one tap.",
  applicationName: "VendorScout",
  appleWebApp: {
    capable: true,
    title: "VendorScout",
    statusBarStyle: "black",
  },
  keywords: [
    "vendor events Georgia",
    "vendor events Florida",
    "farmers market vendor application",
    "festival vendor opportunities",
    "market day intelligence",
  ],
  openGraph: {
    title: "VendorScout — every market day in GA + FL, found and filed",
    description:
      "Autonomous scouting across 226 counties, verified vendor opportunities, and one-tap applications.",
    type: "website",
  },
  robots: { index: true, follow: true },
};

export const viewport: Viewport = {
  themeColor: "#06080a",
  colorScheme: "dark",
  width: "device-width",
  initialScale: 1,
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="en"
      className={`${geistSans.variable} ${geistMono.variable} ${instrument.variable} h-full antialiased`}
    >
      <body className="min-h-full flex flex-col bg-ink text-paper">{children}</body>
    </html>
  );
}
