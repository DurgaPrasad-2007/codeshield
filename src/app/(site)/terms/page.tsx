import { Article } from "@/components/SiteFrame";

export const metadata = { title: "Terms" };

export default function TermsPage() {
  return (
    <Article title="Terms of use" intro="The rules for using CodeShield.">
      <section>
        <h2>Your code and your targets</h2>
        <p>Scan only code you own or have permission to review. Check headers only on sites you own or are allowed to test.</p>
      </section>
      <section>
        <h2>Fair use</h2>
        <p>Do not try to reach other accounts, overload the service or use it to attack other systems.</p>
      </section>
      <section>
        <h2>No guarantee</h2>
        <p>CodeShield is provided as it is. Its rules can miss flaws and can flag safe code, and suggested fixes need review before you use them. You are responsible for the security of your software.</p>
      </section>
      <section>
        <h2>Your account</h2>
        <p>Keep your password private. You can delete your account at any time from the Account page. The operator may remove accounts that break these terms.</p>
      </section>
    </Article>
  );
}
