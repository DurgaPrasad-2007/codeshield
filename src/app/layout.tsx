import type { Metadata } from "next";
import { Geist } from "next/font/google";
import localFont from "next/font/local";
import "./globals.css";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

// Self-hosted because the Google Fonts subset drops the "zero" (slashed zero) feature.
const jetbrainsMono = localFont({
  src: "./fonts/JetBrainsMono-Regular.woff2",
  variable: "--font-code",
});

export const metadata: Metadata = {
  title: { default: "CodeShield", template: "%s · CodeShield" },
  description:
    "Scan web projects for OWASP vulnerabilities, map attack surfaces, grade HTTP security headers and track remediation.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="en"
      className={`${geistSans.variable} ${jetbrainsMono.variable} antialiased`}
      suppressHydrationWarning
    >
      <head>
        <script
          dangerouslySetInnerHTML={{
            __html: `(function(){var t;try{t=localStorage.getItem('codeshield-theme')}catch(e){}document.documentElement.setAttribute('data-theme',t==='light'?'light':'dark')})();`,
          }}
        />
      </head>
      <body>
        {children}
      </body>
    </html>
  );
}
