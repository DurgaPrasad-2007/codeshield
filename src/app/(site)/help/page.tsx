import { Article } from "@/components/SiteFrame";
import { SEVERITIES, SEVERITY } from "@/components/severity";
import { SEVERITY_WEIGHT } from "@/lib/scanner/engine";
import { gradeFromScore } from "@/lib/utils";

export const metadata = { title: "Help and FAQ" };

// Grade boundaries are read from the scoring code, so this table cannot drift from it.
const GRADES = [...new Set(Array.from({ length: 101 }, (_, i) => gradeFromScore(100 - i)))].map((grade) => {
  const scores = Array.from({ length: 101 }, (_, i) => i).filter((i) => gradeFromScore(i) === grade);
  return { grade, range: `${scores[0]} to ${scores[scores.length - 1]}` };
});

const FAQ: Array<[question: string, answer: string]> = [
  ["Does CodeShield run my code?", "No. It reads the text of your files and matches it against fixed rules."],
  ["Is a clean scan proof that my code is secure?", "No. The rules can miss flaws and can flag safe lines. Treat a clean scan as one check among several."],
  ["What do the statuses mean?", "Open is new. In review means someone is looking at it. Mitigated means it has been fixed. False positive means the rule was wrong about that line."],
  ["What is View as?", "It previews the analyst and viewer limits inside your own workspace. A viewer can only read, an analyst can scan and move findings into review, and an admin can do everything."],
  ["I forgot my password. Can I reset it?", "Not yet. There is no password reset, because it needs an email service. Keep your password in a password manager."],
  ["How do I delete my data?", "Delete single scans from the Overview, or delete your whole account from the Account page."],
  ["Can other people see my scans?", "No other account can open them. Whoever runs the server can read the database."],
];

export default function HelpPage() {
  return (
    <Article title="Help and FAQ" intro="How scanning, scoring and accounts work.">
      <section id="start">
        <h2>Getting started</h2>
        <ol>
          <li>Create an account. It comes with three scanned sample projects.</li>
          <li>Open the Scanner, then paste code or upload files and run a scan.</li>
          <li>Read each finding, apply the suggested change where it fits, and scan again.</li>
        </ol>
      </section>
      <section id="scoring">
        <h2>How scoring works</h2>
        <p>Every scan starts at 100. Each finding takes points off, and the score does not go below 0.</p>
        <ul>
          {SEVERITIES.map((s) => (
            <li key={s}>
              {SEVERITY[s].label}: {SEVERITY_WEIGHT[s]} points
            </li>
          ))}
        </ul>
        <table>
          <thead>
            <tr>
              <th scope="col">Grade</th>
              <th scope="col">Score</th>
            </tr>
          </thead>
          <tbody>
            {GRADES.map(({ grade, range }) => (
              <tr key={grade}>
                <td>{grade}</td>
                <td>{range}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>
      <section id="limits">
        <h2>File types and limits</h2>
        <ul>
          <li>Uploads: .ts, .tsx, .js, .jsx, .py, .json, .txt and .env files.</li>
          <li>Up to 25 files in one scan, each under 250,000 characters.</li>
          <li>Findings keep the flagged line as written, so remove real secrets before scanning.</li>
        </ul>
      </section>
      <section id="faq">
        <h2>Common questions</h2>
        {FAQ.map(([question, answer]) => (
          <details key={question}>
            <summary>{question}</summary>
            <p>{answer}</p>
          </details>
        ))}
      </section>
    </Article>
  );
}
