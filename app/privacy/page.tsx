import type { Metadata } from "next";
import { SiteFooter, SiteNav } from "@/components/marketing/SiteChrome";
import { PrivacyControls } from "@/components/PrivacyControls";

export const metadata: Metadata = { title: "Privacy, accessibility and contact", description: "What Slate stores, what it never collects, and how to export or delete it." };

/** What Slate stores and why, the controls over it, accessibility, and how to reach a person. */
export default function PrivacyPage() {
  const contact = process.env.CONTACT_EMAIL;
  return (
    <div className="min-h-screen">
      <SiteNav />
      <main id="main" className="mx-auto max-w-3xl space-y-14 px-4 py-16 sm:px-6">
        <header>
          <h1 className="mt-3 font-display text-4xl font-extrabold tracking-tight">Privacy, accessibility and contact</h1>
        </header>

        <section aria-labelledby="privacy" className="space-y-4 text-[15px] leading-relaxed text-foreground/85">
          <h2 id="privacy" className="font-display text-2xl font-extrabold text-foreground">Privacy</h2>
          <p><strong className="text-foreground">No account needed.</strong> Your work belongs to this browser, identified by a random cookie (<code>slate_owner</code>). Nobody else can open it unless you share a link.</p>
          <p><strong className="text-foreground">If you create an account</strong>, Slate stores your email, an optional name, and a one-way (scrypt) hash of your password, never the password itself. Your sessions are stored only as hashes. Signing in links this browser to your account so your work follows you; signing out gives this browser a fresh, empty identity. Sign-ins, sharing and deletions are recorded in an audit log without any of your content.</p>
          <p><strong className="text-foreground">What is stored:</strong> the problems and working you check, the lessons you make, your practice answers, and feedback you choose to give, on the server that runs this Slate. It is used to show you your work, your progress and suggestions, nothing else.</p>
          <p><strong className="text-foreground">What is sent elsewhere:</strong> nothing when you check working. Trace runs on Slate&apos;s own code. Only if you ask for an animated lesson, or ask a model to read working Slate couldn&apos;t, is your text sent to the configured model provider to do that job.</p>
          <p><strong className="text-foreground">Product analytics</strong> record that things happened (a check was made, a practice problem was solved, how long a diagnosis took), never what you wrote, and identify you only by a one-way hash. You can switch them off below.</p>
          <p><strong className="text-foreground">Sharing</strong> is off until you create a link for one lesson, explanation or collection. Each link is a random token you can make unlisted or public, give an expiry, and revoke on its own. Viewers never see your code, answers or history; a shared explanation shows your own working only if you include it.</p>
          <p><strong className="text-foreground">In a classroom warm-up</strong>, a student gives a nickname and their working, nothing else: no account, email or name. The board shows only counts and mathematics. The teacher who ran it can see nicknames beside answers in a private report. Both are deleted after 30 days, next time that Slate&apos;s classrooms are used, and only the class&apos;s totals stay. A student is identified by a code that is different in every warm-up, so their answers can&apos;t be linked over time. Answers are checked by Slate&apos;s own code and never sent to a model provider. A student can delete their own answers from the browser they used, below.</p>
          <p><strong className="text-foreground">Practice records</strong> (which questions you answered, whether you were right, and whether you used help) are kept so your progress reflects what you did. They are yours: exported with everything else, deleted with everything else.</p>
        </section>

        <section aria-labelledby="controls" className="space-y-4">
          <h2 id="controls" className="font-display text-2xl font-extrabold">Your controls</h2>
          <PrivacyControls />
        </section>

        <section aria-labelledby="accessibility" id="accessibility" className="scroll-mt-24 space-y-4 text-[15px] leading-relaxed text-foreground/85">
          <h2 className="font-display text-2xl font-extrabold text-foreground">Accessibility</h2>
          <p>Slate is built to be usable with a keyboard and a screen reader: every control is a real button, link or labelled input; mathematics is rendered with KaTeX, which includes MathML for assistive technology; each interactive picture describes in words what it shows as you move it; a wrong step is marked with an icon and a label, not by colour alone; animations respect your reduced-motion setting (or the one in Settings), and Settings also offers a high-contrast theme.</p>
          <p>If something gets in your way, please tell us below: it will be treated as a bug.</p>
        </section>

        <section aria-labelledby="contact" id="contact" className="scroll-mt-24 space-y-3 text-[15px] leading-relaxed text-foreground/85">
          <h2 className="font-display text-2xl font-extrabold text-foreground">Contact</h2>
          {contact ? (
            <p>Write to <a href={"mailto:" + contact} className="text-primary underline decoration-brand decoration-2 underline-offset-4 hover:decoration-current">{contact}</a> about anything: a wrong diagnosis, a privacy request, an accessibility problem.</p>
          ) : (
            <p>This Slate instance hasn&apos;t published a contact address. Contact the person or organisation that gave you the link.</p>
          )}
        </section>
      </main>
      <SiteFooter />
    </div>
  );
}
