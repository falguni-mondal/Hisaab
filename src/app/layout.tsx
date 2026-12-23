import type { Metadata, Viewport } from "next";
import {
  Bricolage_Grotesque,
  Plus_Jakarta_Sans,
  JetBrains_Mono,
} from "next/font/google";
import { ThemeProvider } from "@/components/providers/theme-provider";
import { SmoothScrollProvider } from "@/components/providers/smooth-scroll-provider";
import { PwaProvider } from "@/components/providers/pwa-provider";
import { NativeBridgeProvider } from "@/components/providers/native-bridge-provider";
import { UiFeedbackHost } from "@/components/ui/ui-feedback-host";
import "./globals.css";

const bricolage = Bricolage_Grotesque({
  subsets: ["latin"],
  variable: "--font-bricolage",
  display: "swap",
});

const jakarta = Plus_Jakarta_Sans({
  subsets: ["latin"],
  variable: "--font-jakarta",
  display: "swap",
});

const jetbrains = JetBrains_Mono({
  subsets: ["latin"],
  variable: "--font-jetbrains",
  display: "swap",
});

export const metadata: Metadata = {
  title: "Hisaab — Smart Financial & Calculation Suite",
  description: "Offline-first personal & group finance suite for India.",
  manifest: "/manifest.webmanifest",
  icons: {
    icon: [{ url: "/icon.svg", type: "image/svg+xml", sizes: "any" }],
    shortcut: [{ url: "/icon.svg", type: "image/svg+xml" }],
  },
  appleWebApp: {
    capable: true,
    statusBarStyle: "black-translucent",
    title: "Hisaab",
  },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#F8F7F4" },
    { media: "(prefers-color-scheme: dark)", color: "#0E1116" },
  ],
};

/**
 * Runs synchronously before first paint (0ms):
 * 1. Applies saved dark/light theme class so dark mode never flashes light.
 * 2. Raises the privacy curtain if a local PIN is active so balances never flash.
 */
const BOOT_INIT_SCRIPT = `(function(){try{var r=document.documentElement;var t=localStorage.getItem("hisaab-theme");var d=t==="dark"||((!t||t==="system")&&window.matchMedia("(prefers-color-scheme: dark)").matches);if(d){r.classList.add("dark");r.style.colorScheme="dark";}else{r.classList.remove("dark");r.style.colorScheme="light";}var p=location.pathname;if((p==="/"||p==="/index.html")&&localStorage.getItem("hisaab-pin-active")==="1"&&sessionStorage.getItem("hisaab-pin-unlocked")!=="1"){r.setAttribute("data-pin-locked","1");}}catch(e){}})();`;

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html
      lang="en"
      suppressHydrationWarning
      className={`${bricolage.variable} ${jakarta.variable} ${jetbrains.variable}`}
    >
      <head>
        <script dangerouslySetInnerHTML={{ __html: BOOT_INIT_SCRIPT }} />
      </head>
      <body className="bg-canvas text-ink font-sans antialiased selection:bg-accent/20">
        <ThemeProvider>
          <NativeBridgeProvider />
          <PwaProvider />
          <SmoothScrollProvider>{children}</SmoothScrollProvider>
          <UiFeedbackHost />
        </ThemeProvider>
      </body>
    </html>
  );
}