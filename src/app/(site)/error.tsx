"use client";

import { ErrorScreen } from "@/components/ErrorScreen";

export default function Error({ error, retry }: { error: Error & { digest?: string }; retry: () => void }) {
  return <ErrorScreen retry={retry} reference={error.digest} />;
}
