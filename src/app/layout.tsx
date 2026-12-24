import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";
import "./globals.css";

export const metadata: Metadata = {
  title: "Pinclips",
  applicationName: "Pinclips",
  manifest: "/manifest.webmanifest",
  appleWebApp: { capable: true, title: "Pinclips", statusBarStyle: "black-translucent" },
  description: "Pinclips",
  icons: { icon: "/pixora-brand.jpg", apple: "/pixora-brand.jpg" },
};

export const viewport: Viewport = {
  themeColor: "#05070a",
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
};

const boot = `try{var a=localStorage.getItem('gs-accent');if(a)document.documentElement.dataset.accent=a;if(localStorage.getItem('gs-calm')==='1')document.documentElement.classList.add('calm');if(localStorage.getItem('gs-data-saver')==='1')document.documentElement.classList.add('data-saver')}catch(e){}`;

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en" className="dark" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: boot }} />
        <link rel="stylesheet" href="/pixora.css?v=20261220-reels-crop-2" />
        <link rel="stylesheet" href="/pixora-final.css?v=20261224-apple-native-polish-1" />
      </head>
      <body>{children}</body>
    </html>
  );
}
