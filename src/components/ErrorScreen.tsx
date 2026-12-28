"use client";

import Link from "next/link";
import { MissingArt } from "./Art";

/** What a visitor sees when a page fails. Never shows the underlying error, which may hold private detail. */
export function ErrorScreen({ retry, reference }: { retry: () => void; reference?: string }) {
  return (
    <div role="alert" className="flex flex-col items-center px-4 py-16 text-center">
      <MissingArt className="w-56" />
      <h1 className="mt-8 text-3xl font-semibold tracking-[-0.03em]">Something went wrong</h1>
      <p className="hint mt-2 max-w-sm">This page could not be loaded. Your saved scans are not affected.</p>
      {reference && <p className="mt-2 font-mono text-xs text-muted-foreground">Reference {reference}</p>}
      <div className="mt-6 flex flex-wrap justify-center gap-2">
        <button onClick={retry} className="btn btn-primary">
          Try again
        </button>
        <Link href="/" className="btn btn-secondary">
          Go to the home page
        </Link>
      </div>
    </div>
  );
}
