import Link from "next/link";
import { MissingArt } from "@/components/Art";

export const metadata = { title: "Page not found" };

export default function NotFound() {
  return (
    <main className="flex min-h-svh flex-col items-center justify-center px-4 py-16 text-center">
      <MissingArt className="w-64" />
      <h1 className="mt-8 text-3xl font-semibold tracking-[-0.03em]">Page not found</h1>
      <p className="hint mt-2 max-w-sm">Nothing lives at this address. The overview shows where your project stands.</p>
      <Link href="/overview" className="btn btn-primary mt-6">
        Go to overview
      </Link>
    </main>
  );
}
