import { Check, CircleAlert, X } from "lucide-react";
import { formatRelativeTime, plural } from "@/lib/utils";

export { plural };

export function PageHeader({
  title,
  description,
  children,
}: {
  title: string;
  description: string;
  children?: React.ReactNode;
}) {
  return (
    <header className="flex flex-col gap-4 pb-4 md:flex-row md:items-end md:justify-between">
      <div className="min-w-0">
        <h1 className="text-4xl font-semibold tracking-[-0.04em] sm:text-5xl">{title}</h1>
        <p className="mt-2 max-w-2xl text-[0.9375rem] leading-relaxed text-muted-foreground">{description}</p>
      </div>
      {children && <div className="flex flex-wrap items-center gap-2 md:shrink-0">{children}</div>}
    </header>
  );
}

export interface Notice {
  kind: "ok" | "err";
  text: string;
}

export function Banner({ notice, onDismiss }: { notice: Notice; onDismiss?: () => void }) {
  const failed = notice.kind === "err";
  const Icon = failed ? CircleAlert : Check;
  return (
    <div
      role={failed ? "alert" : "status"}
      className="flex items-start gap-3 rounded-lg border bg-card px-4 py-3 text-sm"
    >
      <span className={`flex size-5 shrink-0 items-center justify-center rounded-full text-primary-foreground ${failed ? "bg-danger" : "bg-success"}`}>
        <Icon className="size-3.5" aria-hidden />
      </span>
      <p className="min-w-0 flex-1 break-words">
        <span className="font-semibold">{failed ? "Error: " : "Done: "}</span>
        {notice.text}
      </p>
      {onDismiss && (
        <button onClick={onDismiss} aria-label="Dismiss message" className="-m-2 rounded-md p-2 text-muted-foreground hover:text-foreground">
          <X className="size-4" aria-hidden />
        </button>
      )}
    </div>
  );
}

/** Feedback for an action: fixed to the viewport, so it is visible from anywhere and never moves the page. */
export function Toast({ notice, onDismiss }: { notice: Notice | null; onDismiss: () => void }) {
  if (!notice) return null;
  return (
    <div className="rise fixed inset-x-4 bottom-4 z-40 mx-auto max-w-lg rounded-lg bg-card shadow-overlay">
      <Banner notice={notice} onDismiss={onDismiss} />
    </div>
  );
}

export function EmptyState({
  title,
  description,
  children,
}: {
  title: string;
  description: string;
  children?: React.ReactNode;
}) {
  return (
    <div className="card flex flex-col items-center px-6 py-10 text-center">
      <p className="section-title">{title}</p>
      <p className="hint mt-1 max-w-md">{description}</p>
      {children && <div className="mt-5 flex w-full flex-col items-center gap-3">{children}</div>}
    </div>
  );
}

export function TimeAgo({ iso }: { iso: string }) {
  return (
    // Server and client clocks differ by a moment, so the relative text may too.
    <time dateTime={iso} suppressHydrationWarning className="whitespace-nowrap">
      {formatRelativeTime(iso)}
    </time>
  );
}

export function scoreTone(score: number): string {
  return score >= 85 ? "text-success" : score >= 65 ? "text-warning" : "text-danger";
}
