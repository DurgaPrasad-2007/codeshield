"use client";

// Replaces the root layout when that fails, so it brings its own document and styles.
import "./globals.css";
import { ErrorScreen } from "@/components/ErrorScreen";

export default function GlobalError({ error, retry }: { error: Error & { digest?: string }; retry: () => void }) {
  return (
    <html lang="en" data-theme="dark">
      <body>
        <title>Something went wrong · CodeShield</title>
        <ErrorScreen retry={retry} reference={error.digest} />
      </body>
    </html>
  );
}
