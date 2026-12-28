"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { BookOpen, CircleAlert, GlobeLock, LayoutDashboard, Menu, Network, ScanSearch, Search, ShieldAlert, X, LogOut } from "lucide-react";
import { Mark } from "./Art";
import { cn } from "@/lib/utils";
import type { Role } from "@/types";
import { logOut } from "@/app/auth-actions";
import { ThemeToggle } from "./ThemeToggle";

const NAV_ITEMS = [
  { href: "/overview", label: "Overview", icon: LayoutDashboard },
  { href: "/scanner", label: "Scanner", icon: ScanSearch },
  { href: "/surface", label: "Attack surface", icon: Network },
  { href: "/findings", label: "Findings", icon: ShieldAlert },
  { href: "/headers", label: "Headers", icon: GlobeLock },
  { href: "/architecture", label: "Rules & benchmarks", icon: BookOpen },
];

export function Brand({ href = "/overview" }: { href?: string }) {
  return (
    <Link href={href} className="flex items-center gap-3 rounded-lg">
      <Mark className="size-9 shrink-0 rounded-[25%] bg-brand text-brand-foreground" />
      <span className="text-lg font-semibold tracking-[-0.035em]">CodeShield</span>
    </Link>
  );
}

function NavLinks({ pathname, onNavigate }: { pathname: string; onNavigate?: () => void }) {
  const current = NAV_ITEMS.findIndex(({ href }) => pathname.startsWith(href));

  return (
    <nav aria-label="Main" className="relative space-y-1 [--row:2.75rem] lg:[--row:2.5rem]">
      {/* The highlight slides between items. */}
      {current >= 0 && (
        <span
          aria-hidden
          className="absolute inset-x-0 top-0 h-(--row) rounded-lg bg-muted transition-[translate] duration-300 ease-out"
          style={{ translate: `0 calc(${current} * (var(--row) + 0.25rem))` }}
        />
      )}
      {NAV_ITEMS.map(({ href, label, icon: Icon }) => {
        const active = pathname.startsWith(href);
        return (
          <Link
            key={href}
            href={href}
            onClick={onNavigate}
            aria-current={active ? "page" : undefined}
            className={cn(
              "relative flex h-11 items-center gap-3 whitespace-nowrap rounded-lg px-2 text-sm font-medium transition-colors lg:h-10",
              active ? "text-foreground" : "text-muted-foreground hover:bg-muted hover:text-foreground"
            )}
          >
            <span className={cn("flex size-7 shrink-0 items-center justify-center rounded-md transition-colors", active && "bg-primary text-primary-foreground")}>
              <Icon className="size-4" aria-hidden />
            </span>
            {label}
          </Link>
        );
      })}
    </nav>
  );
}

function Account({ user }: { user: { name: string; email: string } }) {
  return (
    <div className="flex items-center gap-2 border-t p-3">
      <Link href="/account" className="min-w-0 flex-1 rounded-lg px-1 py-1 transition-colors hover:bg-muted">
        <span className="block truncate text-sm font-medium">{user.name}</span>
        <span className="block truncate text-xs text-muted-foreground">{user.email}</span>
      </Link>
      <form action={logOut}>
        <button className="btn btn-secondary btn-icon" aria-label="Sign out" title="Sign out">
          <LogOut className="size-4" aria-hidden />
        </button>
      </form>
    </div>
  );
}

export function AppShell({ initialRole, user, children }: { initialRole: Role; user: { name: string; email: string }; children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const drawer = useRef<HTMLDialogElement>(null);
  const palette = useRef<HTMLDialogElement>(null);
  const [query, setQuery] = useState("");
  const [cursor, setCursor] = useState(0);
  const [role, setRole] = useState<Role>(initialRole);
  const [roleBusy, setRoleBusy] = useState(false);
  const [roleError, setRoleError] = useState("");
  const [health, setHealth] = useState({ database: "Checking", worker: "Checking" });

  const matches = [...NAV_ITEMS, { href: "/help", label: "Help and FAQ", icon: BookOpen }].filter((item) => item.label.toLowerCase().includes(query.trim().toLowerCase()));

  const openPalette = () => {
    setQuery("");
    setCursor(0);
    if (!palette.current?.open) palette.current?.showModal();
  };

  const go = (href: string) => {
    palette.current?.close();
    router.push(href);
  };

  useEffect(() => {
    fetch("/api/health")
      .then((r) => r.json())
      .then((d: { database?: string; pythonWorker?: string }) =>
        setHealth({
          database: d.database === "sqlite-ready" ? "Connected" : "Unavailable",
          worker: d.pythonWorker === "connected" ? "Connected" : d.pythonWorker === "unreachable" ? "Unreachable" : "Off",
        })
      )
      .catch(() => setHealth({ database: "Unavailable", worker: "Unavailable" }));
  }, []);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (!(e.metaKey || e.ctrlKey) || e.key.toLowerCase() !== "k") return;
      e.preventDefault();
      if (palette.current?.open) palette.current.close();
      else openPalette();
    };
    const onStorage = (e: StorageEvent) => {
      if (e.key === "codeshield-theme" && e.newValue) document.documentElement.setAttribute("data-theme", e.newValue);
    };
    // Tells the hovered card where the pointer is, for its edge light.
    const onPointer = (e: PointerEvent) => {
      const card = (e.target as Element).closest?.<HTMLElement>(".card");
      if (!card) return;
      const box = card.getBoundingClientRect();
      card.style.setProperty("--mx", `${e.clientX - box.left}px`);
      card.style.setProperty("--my", `${e.clientY - box.top}px`);
    };
    window.addEventListener("pointermove", onPointer, { passive: true });
    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("storage", onStorage);
    return () => {
      window.removeEventListener("pointermove", onPointer);
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("storage", onStorage);
    };
  }, []);

  const changeRole = async (next: Role) => {
    setRoleBusy(true);
    setRoleError("");
    try {
      const res = await fetch("/api/auth/role", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ role: next }),
      });
      if (!res.ok) throw new Error();
      setRole(next);
      window.dispatchEvent(new Event("codeshield-role-changed"));
      router.refresh();
    } catch {
      setRoleError("The role could not be changed. Check your connection and try again.");
    } finally {
      setRoleBusy(false);
    }
  };

  return (
    <div className="flex min-h-svh">
      <a href="#content" className="btn btn-primary sr-only focus-visible:not-sr-only focus-visible:fixed focus-visible:left-3 focus-visible:top-3 focus-visible:z-50">
        Skip to content
      </a>

      <aside className="sticky top-0 hidden h-svh w-60 shrink-0 flex-col border-r bg-card lg:flex">
        <div className="flex h-16 shrink-0 items-center border-b px-4">
          <Brand />
        </div>
        <div className="flex-1 overflow-y-auto p-3">
          <NavLinks pathname={pathname} />
        </div>
        <dl className="space-y-2 border-t p-4 text-xs">
          {[
            ["Database", health.database],
            ["Python analyzer", health.worker],
          ].map(([label, value]) => (
            <div key={label} className="flex justify-between gap-2">
              <dt className="text-muted-foreground">{label}</dt>
              <dd className="flex items-center gap-1.5 font-medium">
                <span aria-hidden className={cn("size-1.5 rounded-full", value === "Connected" ? "bg-success" : "bg-muted-foreground")} />
                {value}
              </dd>
            </div>
          ))}
        </dl>
        <Account user={user} />
      </aside>

      <dialog
        ref={drawer}
        aria-label="Navigation"
        onClick={(e) => e.target === e.currentTarget && e.currentTarget.close()}
        className="drawer m-0 h-dvh max-h-none w-72 max-w-[85vw] border-r bg-card p-0 text-foreground shadow-overlay"
      >
        <div className="flex h-16 items-center justify-between border-b px-4">
          <span className="font-semibold">CodeShield</span>
          <button onClick={() => drawer.current?.close()} className="btn btn-secondary btn-icon" aria-label="Close navigation">
            <X className="size-4" aria-hidden />
          </button>
        </div>
        <div className="p-3">
          <NavLinks pathname={pathname} onNavigate={() => drawer.current?.close()} />
        </div>
        <Account user={user} />
      </dialog>

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-30 flex h-16 shrink-0 items-center border-b bg-background/60 backdrop-blur-xl">
          <div className="mx-auto flex w-full max-w-[100rem] items-center gap-2 px-4 sm:px-6 lg:px-8">
          <button onClick={() => drawer.current?.showModal()} className="btn btn-secondary btn-icon lg:hidden" aria-label="Open navigation">
            <Menu className="size-4" aria-hidden />
          </button>

          <div className="ml-auto flex items-center gap-2">
            <button onClick={openPalette} className="btn btn-secondary max-md:hidden">
              <Search className="size-4" aria-hidden />
              Jump to
              <kbd className="rounded border bg-muted px-1.5 py-0.5 font-mono text-xs text-muted-foreground">Ctrl K</kbd>
            </button>

            <label className="flex items-center gap-2 text-sm text-muted-foreground">
              <span className="max-sm:sr-only">View as</span>
              <select
                value={role}
                disabled={roleBusy}
                onChange={(e) => changeRole(e.target.value as Role)}
                className="input w-32"
              >
                <option value="admin">Admin</option>
                <option value="analyst">Analyst</option>
                <option value="viewer">Viewer</option>
              </select>
            </label>

            <ThemeToggle />
          </div>
          </div>
        </header>

        {roleError && (
          <p role="alert" className="flex items-center gap-2 border-b bg-muted px-4 py-2 text-sm sm:px-6 lg:px-8">
            <CircleAlert className="size-4 shrink-0 text-danger" aria-hidden />
            {roleError}
          </p>
        )}

        <main id="content" className="flex-1">
          <div className="mx-auto w-full max-w-[100rem] px-4 py-6 sm:px-6 sm:py-8 lg:px-8">{children}</div>
        </main>

        <footer className="border-t">
          <nav aria-label="Footer" className="mx-auto flex w-full max-w-[100rem] flex-wrap gap-x-5 gap-y-1 px-4 py-4 text-sm text-muted-foreground sm:px-6 lg:px-8">
            <span className="mr-auto">© {new Date().getFullYear()} CodeShield</span>
            {[
              ["/help", "Help"],
              ["/privacy", "Privacy"],
              ["/terms", "Terms"],
            ].map(([href, label]) => (
              <Link key={href} href={href} className="rounded transition-colors hover:text-foreground">
                {label}
              </Link>
            ))}
          </nav>
        </footer>
      </div>

      <dialog
        ref={palette}
        aria-label="Jump to a page"
        onClick={(e) => e.target === e.currentTarget && e.currentTarget.close()}
        className="mx-auto mt-24 w-[min(32rem,calc(100vw-2rem))] overflow-hidden rounded-xl border bg-card p-0 text-foreground shadow-overlay"
      >
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (matches[cursor]) go(matches[cursor].href);
          }}
        >
          <div className="border-b p-2">
            <input
              autoFocus
              role="combobox"
              aria-label="Search pages"
              aria-expanded
              aria-controls="palette-list"
              aria-activedescendant={matches[cursor] ? `palette-${cursor}` : undefined}
              value={query}
              placeholder="Search pages…"
              onChange={(e) => {
                setQuery(e.target.value);
                setCursor(0);
              }}
              onKeyDown={(e) => {
                if (e.key !== "ArrowDown" && e.key !== "ArrowUp") return;
                e.preventDefault();
                const step = e.key === "ArrowDown" ? 1 : -1;
                setCursor((c) => (matches.length ? (c + step + matches.length) % matches.length : 0));
              }}
              className="input"
            />
          </div>
          <ul id="palette-list" role="listbox" aria-label="Pages" className="max-h-80 overflow-y-auto p-2">
            {matches.map((item, i) => (
              <li
                key={item.href}
                id={`palette-${i}`}
                role="option"
                aria-selected={i === cursor}
                onMouseMove={() => setCursor(i)}
                onClick={() => go(item.href)}
                className={cn("flex h-11 cursor-pointer items-center gap-3 rounded-lg px-3 text-sm", i === cursor && "bg-muted")}
              >
                <item.icon className="size-4 text-muted-foreground" aria-hidden />
                {item.label}
              </li>
            ))}
          </ul>
          {matches.length === 0 && <p className="hint px-5 pb-5 text-center">No page matches “{query}”.</p>}
        </form>
      </dialog>
    </div>
  );
}
