import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";
import "./globals.css";

export const metadata: Metadata = {
  title: "Pixora — Your social world",
  description: "Photos, stories, clips and messages — all in one place.",
};

export const viewport: Viewport = {
  themeColor: "#05070a",
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
};

const boot = `try{var a=localStorage.getItem('gs-accent');if(a)document.documentElement.dataset.accent=a;if(localStorage.getItem('gs-calm')==='1')document.documentElement.classList.add('calm')}catch(e){}`;

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: boot }} />
        <link rel="stylesheet" href="/pixora.css?v=20261218-reels-highlights-comments-2" />
      </head>
      <body>{children}</body>
    </html>
  );
}
