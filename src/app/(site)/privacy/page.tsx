import { Article } from "@/components/SiteFrame";

export const metadata = { title: "Privacy" };

export default function PrivacyPage() {
  return (
    <Article title="Privacy" intro="What CodeShield stores, what leaves the server, and how to delete it.">
      <section>
        <h2>What is stored</h2>
        <ul>
          <li>Your name and email address.</li>
          <li>A salted hash of your password, never the password itself.</li>
          <li>A hash of each sign-in session and when it expires.</li>
          <li>Project names, scan results, scores and the attack surface map, including file names.</li>
          <li>The lines a scan flagged, exactly as written. If a flagged line holds a secret, the secret is stored with it. Whole files are not saved.</li>
          <li>An audit log of actions in your workspace, including the address of sites whose headers you check.</li>
        </ul>
      </section>
      <section>
        <h2>What leaves the server</h2>
        <ul>
          <li>A header check sends a request from the server to the address you enter.</li>
          <li>If the operator has configured the optional Python analyzer, your Python files are sent to it.</li>
          <li>CodeShield has no advertising or analytics trackers.</li>
        </ul>
      </section>
      <section>
        <h2>Cookies and browser storage</h2>
        <ul>
          <li>A session cookie keeps you signed in for up to 7 days.</li>
          <li>A role cookie remembers your View as choice for up to 7 days.</li>
          <li>Your light or dark theme choice is kept in your browser&apos;s local storage.</li>
        </ul>
      </section>
      <section>
        <h2>Deleting your data</h2>
        <p>Deleting a scan removes its results. Its audit log entry stays. Deleting your account from the Account page removes your profile, sessions, scans, findings and audit log. It does not change separate database backups the operator may hold.</p>
      </section>
    </Article>
  );
}
