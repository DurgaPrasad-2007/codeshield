/**
 * Line-level code fixes. Every function rewrites the flagged line itself and
 * returns null when it cannot do so safely (the UI then shows guidance only).
 */

/** Turn an interpolated or concatenated SQL call into a parameterized one. */
export function parameterizeSql(line: string, isPython: boolean): string | null {
  const call = /\.(query|execute|exec|raw|prepare)\s*\(\s*/.exec(line);
  if (!call) return null;
  const head = line.slice(0, call.index + call[0].length);
  const rest = line.slice(head.length);
  const params: string[] = [];
  const mark = () => (isPython ? "%s" : `$${params.length}`);

  const template = isPython ? /^f"([^"\\]*)"\s*\)/.exec(rest) : /^`([^`\\]*)`\s*\)/.exec(rest);
  if (template) {
    // '%${x}%' keeps its wildcards inside the bound value, not the SQL text.
    const slot = isPython ? /('?)(%?)\{([^{}]+)\}(%?)\1/g : /('?)(%?)\$\{([^{}]+)\}(%?)\1/g;
    const sql = template[1].replace(slot, (_m, _q, pre: string, expr: string, post: string) => {
      const wrapped = isPython ? `f"${pre}{${expr}}${post}"` : `\`${pre}\${${expr}}${post}\``;
      params.push(pre || post ? wrapped : expr);
      return mark();
    });
    if (params.length === 0) return null;
    const bound = isPython ? `(${params.join(", ")},)` : `[${params.join(", ")}]`;
    return `${head}"${sql}", ${bound})${rest.slice(template[0].length)}`;
  }

  const concat = /^"([^"\\]*)"\s*\+\s*([A-Za-z_][\w.]*)\s*\)/.exec(rest);
  if (concat && !isPython) {
    params.push(concat[2]);
    return `${head}"${concat[1]}${mark()}", [${params[0]}])${rest.slice(concat[0].length)}`;
  }
  return null;
}

/** subprocess.run(f"cmd {arg}", shell=True) -> argument list with no shell. */
export function unshellPython(line: string): string | null {
  const m = /(subprocess\.(?:run|call|Popen)\(\s*)(f?)"([^"'\\|&;<>$`*?]+)"(.*?)shell\s*=\s*True/.exec(line);
  if (!m) return null;
  const args = m[3].trim().split(/\s+/).map((a) => (m[2] && a.includes("{") ? `f"${a}"` : `"${a}"`));
  return line.replace(m[0], () => `${m[1]}[${args.join(", ")}]${m[4]}shell=False`);
}

/**
 * Replace the flagged line in `content`. The line is matched by its text (closest
 * to the reported number), so earlier fixes that added lines do not break later
 * ones. Returns null when the line no longer exists.
 */
export function applyPatch(
  content: string,
  lineNumber: number,
  snippet: string,
  patched: string,
  fixImport?: string
): string | null {
  const lines = content.split(/\r?\n/);
  let target = -1;
  lines.forEach((line, i) => {
    if (line.trimEnd() !== snippet) return;
    if (target === -1 || Math.abs(i - (lineNumber - 1)) < Math.abs(target - (lineNumber - 1))) target = i;
  });
  if (target === -1) return null;
  lines[target] = patched;
  if (fixImport && !lines.includes(fixImport)) {
    // Keep "use client" / "use server" as the first statement.
    lines.splice(/^["']use (client|server)["'];?$/.test(lines[0]?.trim() ?? "") ? 1 : 0, 0, fixImport);
  }
  return lines.join("\n");
}
