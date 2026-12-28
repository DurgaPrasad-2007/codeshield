"use client";

import { useRef } from "react";
import Link from "next/link";
import { Menu, X } from "lucide-react";

/** The phone and tablet menu of the public header. A modal dialog, so Escape and focus return are native. */
export function SiteMenu({ links, signedIn }: { links: Array<[string, string]>; signedIn: boolean }) {
  const drawer = useRef<HTMLDialogElement>(null);
  const account: Array<[string, string]> = signedIn ? [["/overview", "Dashboard"]] : [["/login", "Sign in"], ["/signup", "Get started"]];

  return (
    <>
      <button onClick={() => drawer.current?.showModal()} className="btn btn-secondary btn-icon lg:hidden" aria-label="Open menu">
        <Menu className="size-4" aria-hidden />
      </button>
      <dialog
        ref={drawer}
        aria-label="Menu"
        onClick={(e) => e.target === e.currentTarget && e.currentTarget.close()}
        className="drawer m-0 h-dvh max-h-none w-72 max-w-[85vw] border-r bg-card p-0 text-foreground shadow-overlay"
      >
        <div className="flex h-16 items-center justify-between border-b px-4">
          <span className="font-semibold">CodeShield</span>
          <button onClick={() => drawer.current?.close()} className="btn btn-secondary btn-icon" aria-label="Close menu">
            <X className="size-4" aria-hidden />
          </button>
        </div>
        <nav aria-label="Menu" className="p-3">
          {[...links, ...account].map(([href, label]) => (
            <Link key={href} href={href} onClick={() => drawer.current?.close()} className="flex h-11 items-center rounded-lg px-3 text-sm font-medium transition-colors hover:bg-muted">
              {label}
            </Link>
          ))}
        </nav>
      </dialog>
    </>
  );
}
