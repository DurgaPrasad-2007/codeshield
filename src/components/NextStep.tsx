import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { StepArt, type ArtKind } from "./Art";

/** Ends a page by saying what to do next. */
export function NextStep({ art, text, href, label }: { art: ArtKind; text: string; href: string; label: string }) {
  return (
    <aside className="card flex flex-wrap items-center gap-4 p-4 sm:px-5" aria-label="Next step">
      <StepArt kind={art} className="w-16 shrink-0" />
      <p className="min-w-48 flex-1 text-sm font-medium">{text}</p>
      <Link href={href} className="btn btn-secondary">
        {label}
        <ArrowRight className="size-4 text-primary" aria-hidden />
      </Link>
    </aside>
  );
}
