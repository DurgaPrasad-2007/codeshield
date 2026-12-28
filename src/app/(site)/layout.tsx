import { SiteFooter, SiteHeader } from "@/components/SiteFrame";
import { getCurrentUser } from "@/lib/auth/session";

export default async function SiteLayout({ children }: { children: React.ReactNode }) {
  const signedIn = Boolean(await getCurrentUser());

  return (
    <div className="overflow-clip">
      <a href="#content" className="btn btn-primary sr-only focus-visible:not-sr-only focus-visible:fixed focus-visible:left-3 focus-visible:top-3 focus-visible:z-50">
        Skip to content
      </a>
      <SiteHeader signedIn={signedIn} />
      <main id="content">{children}</main>
      <SiteFooter signedIn={signedIn} />
    </div>
  );
}
