import { cn } from "@/lib/utils";

/** A row of headline numbers with their names underneath. */
export function Stats({ items, className }: { items: ReadonlyArray<readonly [label: string, value: React.ReactNode]>; className?: string }) {
  return (
    <dl className={cn("grid gap-3", items.length === 4 ? "grid-cols-2 sm:grid-cols-4" : "grid-cols-3", className)}>
      {items.map(([label, value]) => (
        <div key={label} className="flex min-w-0 flex-col-reverse justify-end gap-1">
          <dt className="text-xs text-muted-foreground">{label}</dt>
          <dd className="text-2xl font-semibold tabular-nums">{value}</dd>
        </div>
      ))}
    </dl>
  );
}
