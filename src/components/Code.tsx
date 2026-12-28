/** Light syntax colouring for read-only snippets: strings, comments, keywords and numbers. */
const TOKEN =
  /("(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|`(?:\\.|[^`\\])*`)|(\/\/.*|#.*)|\b(async|await|class|const|def|else|export|for|from|function|if|import|let|new|return|try|var|while|True|False|None|true|false|null)\b|\b(\d+)\b/g;
const TONES = ["text-success", "text-muted-foreground", "text-keyword", "text-accent"];

export function Code({ text }: { text: string }) {
  const parts: React.ReactNode[] = [];
  let end = 0;
  for (const match of text.matchAll(TOKEN)) {
    const group = match.slice(1).findIndex((value) => value !== undefined);
    parts.push(
      text.slice(end, match.index),
      <span key={match.index} className={TONES[group]}>
        {match[0]}
      </span>
    );
    end = match.index + match[0].length;
  }
  return <>{[...parts, text.slice(end)]}</>;
}
