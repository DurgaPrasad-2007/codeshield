import Link from "next/link";
import { Brand } from "./AppShell";
import { SiteMenu } from "./SiteMenu";
import { ThemeToggle } from "./ThemeToggle";

export const SECTION_LINKS: Array<[href: string, label: string]> = [
  ["/#demo", "See a scan"],
  ["/#workflow", "How it works"],
  ["/#checks", "What it checks"],
  ["/help", "Help"],
];

export const LEGAL_LINKS: Array<[href: string, label: string]> = [
  ["/privacy", "Privacy"],
  ["/terms", "Terms"],
];

/** The header of every public page. */
export function SiteHeader({ signedIn }: { signedIn: boolean }) {
  return (
    <header className="sticky top-0 z-30 border-b bg-background/60 backdrop-blur-xl">
      <div className="mx-auto flex h-16 max-w-7xl items-center gap-2 px-4 sm:px-6">
        <SiteMenu links={SECTION_LINKS} signedIn={signedIn} />
        <Brand href="/" />
        <nav aria-label="Site" className="ml-6 flex gap-1 max-lg:hidden">
          {SECTION_LINKS.map(([href, label]) => (
            <Link key={href} href={href} className="btn btn-ghost">
              {label}
            </Link>
          ))}
        </nav>
        <div className="ml-auto flex items-center gap-2">
          <ThemeToggle />
          {signedIn ? (
            <Link href="/overview" className="btn btn-primary">
              Dashboard
            </Link>
          ) : (
            <>
              <Link href="/login" className="btn btn-ghost max-sm:hidden">
                Sign in
              </Link>
              <Link href="/signup" className="btn btn-primary max-[420px]:hidden">
                Get started
              </Link>
            </>
          )}
        </div>
      </div>
    </header>
  );
}

export function SiteFooter({ signedIn }: { signedIn: boolean }) {
  const columns: Array<[title: string, links: Array<[string, string]>]> = [
    ["Product", SECTION_LINKS.slice(0, 3)],
    ["Help", [["/help", "Help and FAQ"], ["/help#scoring", "How scoring works"], ["/help#limits", "File types and limits"]]],
    ["Legal", LEGAL_LINKS],
    ["Account", signedIn ? [["/overview", "Dashboard"], ["/account", "Account settings"]] : [["/login", "Sign in"], ["/signup", "Create account"]]],
  ];

  return (
    <footer className="border-t bg-card">
      <div className="mx-auto grid max-w-7xl gap-10 px-4 py-12 sm:px-6 lg:grid-cols-[minmax(0,1.4fr)_minmax(0,3fr)]">
        <div>
          <Brand href="/" />
          <p className="hint mt-3 max-w-[34ch]">Rule-based security scanning that shows the flagged line, the path to it and a suggested fix.</p>
        </div>
        <nav aria-label="Footer" className="grid grid-cols-2 gap-8 sm:grid-cols-4">
          {columns.map(([title, links]) => (
            <div key={title}>
              <h2 className="text-sm font-semibold">{title}</h2>
              <ul className="mt-3">
                {links.map(([href, label]) => (
                  <li key={href}>
                    <Link href={href} className="inline-block rounded py-1.5 text-sm text-muted-foreground transition-colors hover:text-foreground">
                      {label}
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </nav>
      </div>
      <p className="mx-auto max-w-7xl border-t px-4 py-6 text-sm text-muted-foreground sm:px-6">© {new Date().getFullYear()} CodeShield</p>
    </footer>
  );
}

/** Long-form text: help, privacy and terms. */
export function Article({ title, intro, children }: { title: string; intro: string; children: React.ReactNode }) {
  return (
    <article className="mx-auto max-w-3xl px-4 py-16 sm:px-6">
      <h1 className="landing-title">{title}</h1>
      <p className="landing-lead">{intro}</p>
      <div className="prose-page mt-10">{children}</div>
    </article>
  );
}
