import type { CodeFileInput, DetectedFinding, SurfaceEdge, SurfaceNode } from "@/types";

export function extractAttackSurface(
  files: CodeFileInput[],
  findings: DetectedFinding[]
): { nodes: SurfaceNode[]; edges: SurfaceEdge[] } {
  const nodes: SurfaceNode[] = [];
  const edges: SurfaceEdge[] = [];
  const seenIds = new Set<string>();

  const pushNode = (node: SurfaceNode) => {
    if (seenIds.has(node.id)) return;
    seenIds.add(node.id);
    nodes.push(node);
  };

  for (const file of files) {
    const lines = file.content.split(/\r?\n/);
    const fileFindings = findings.filter((f) => f.filePath === file.path);
    const hasCritical = fileFindings.some((f) => f.severity === "critical");
    const hasHigh = fileFindings.some((f) => f.severity === "high");
    const fileRisk: SurfaceNode["risk"] = hasCritical
      ? "critical"
      : hasHigh
      ? "high"
      : "neutral";

    const entryId = `entry:${file.path}`;
    const hasGuard = /(?:requireRole|requireAuth|getSession|verifyToken|Depends\(|zod|safeParse|DOMPurify)/i.test(
      file.content
    );
    const isRouteOrUi =
      file.path.includes("route.") ||
      file.path.includes("api") ||
      file.path.endsWith(".tsx") ||
      file.path.endsWith(".py");

    if (isRouteOrUi) {
      pushNode({
        id: entryId,
        label: file.path.split("/").slice(-2).join("/"),
        kind: "entry",
        filePath: file.path,
        lineNumber: 1,
        risk: fileRisk === "neutral" && hasGuard ? "guarded" : fileRisk,
      });
    }

    const guardId = `guard:${file.path}`;
    if (isRouteOrUi && hasGuard) {
      pushNode({
        id: guardId,
        label: "Auth & Schema Guard",
        kind: "guard",
        filePath: file.path,
        lineNumber: 1,
        risk: "guarded",
      });
      edges.push({
        id: `${entryId}->${guardId}`,
        source: entryId,
        target: guardId,
        label: "validated",
        risk: "guarded",
      });
    }

    lines.forEach((line, idx) => {
      const sinkMatch =
        /\b(?:db\.query|db\.prepare|cursor\.execute|execSync|subprocess\.run|os\.system|dangerouslySetInnerHTML|fetch\s*\(|fs\.readFile)/.exec(
          line
        );
      if (!sinkMatch) return;
      const sinkName = sinkMatch[0].replace("(", "").trim();
      const sinkId = `sink:${file.path}:${idx + 1}`;
      const lineFinding = fileFindings.find((f) => f.lineNumber === idx + 1);
      const sinkRisk: SurfaceNode["risk"] = lineFinding
        ? lineFinding.severity === "critical"
          ? "critical"
          : "high"
        : "neutral";

      pushNode({
        id: sinkId,
        label: `${sinkName} (L${idx + 1})`,
        kind: "sink",
        filePath: file.path,
        lineNumber: idx + 1,
        risk: sinkRisk,
      });

      const fromId = hasGuard ? guardId : entryId;
      if (seenIds.has(fromId)) {
        edges.push({
          id: `${fromId}->${sinkId}`,
          source: fromId,
          target: sinkId,
          label: lineFinding ? lineFinding.cweId : "no finding",
          risk: sinkRisk,
        });
      }
    });
  }

  return { nodes: nodes.slice(0, 24), edges: edges.slice(0, 32) };
}
