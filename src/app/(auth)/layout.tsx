import Link from "next/link";
import { redirect } from "next/navigation";
import { LEGAL_LINKS } from "@/components/SiteFrame";
import { Brand } from "@/components/AppShell";
import { HeroArt } from "@/components/Art";
import { ThemeToggle } from "@/components/ThemeToggle";
import { getCurrentUser } from "@/lib/auth/session";

export default async function AuthLayout({ children }: { children: React.ReactNode }) {
  if (await getCurrentUser()) redirect("/overview");

  return (
    <div className="grid min-h-svh lg:grid-cols-2">
      <div className="flex flex-col p-4 sm:p-8">
        <div className="flex items-center justify-between">
          <Brand href="/" />
          <ThemeToggle />
        </div>
        <main id="content" className="mx-auto flex w-full max-w-sm flex-1 flex-col justify-center py-10">
          {children}
        </main>
        <p className="flex justify-center gap-4 text-sm text-muted-foreground">
          {[["/help", "Help"], ...LEGAL_LINKS].map(([href, label]) => (
            <Link key={href} href={href} className="rounded transition-colors hover:text-foreground">
              {label}
            </Link>
          ))}
        </p>
      </div>
      <aside className="hidden flex-col items-center justify-center gap-8 border-l bg-card p-12 lg:flex">
        <HeroArt className="w-full max-w-lg" />
        <p className="max-w-md text-center text-muted-foreground">
          Your scans, findings and audit log stay in your own workspace. No other account can open them.
        </p>
      </aside>
    </div>
  );
}
