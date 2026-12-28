import { z } from "zod";

const FIELD_LABELS: Record<string, string> = {
  projectName: "Project name",
  framework: "Framework",
  environment: "Environment",
  files: "Files",
  path: "File path",
  content: "File content",
  target: "URL",
  status: "Status",
  role: "Role",
};

/** A readable sentence naming the field to correct, instead of Zod's JSON dump. */
export function describeError(err: unknown, fallback: string): string {
  if (err instanceof z.ZodError) {
    return err.issues
      .map((issue) => {
        const [first, index, leaf] = issue.path;
        const label =
          first === "files" && typeof index === "number"
            ? `File ${index + 1} ${(FIELD_LABELS[String(leaf)] ?? "entry").toLowerCase()}`
            : (FIELD_LABELS[String(first)] ?? "Request");
        return `${label}: ${issue.message}.`;
      })
      .join(" ");
  }
  return err instanceof Error ? err.message : fallback;
}
