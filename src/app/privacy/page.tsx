import type { Metadata } from "next";
import type { ReactNode } from "react";
import { Logo } from "@/components/logo";

export const metadata: Metadata = { title: "Privacy policy", description: "What Akara Spot does with your details when you order from us." };

const PHONE = "+90 533 832 97 78";
const Part = ({ title, children }: { title: string; children: ReactNode }) => <section className="grid gap-2"><h2 className="text-xl leading-7 tracking-[-0.02em] text-ink">{title}</h2>{children}</section>;
const List = ({ items }: { items: string[] }) => <ul className="grid list-disc gap-1.5 pl-5 marker:text-ink-3">{items.map((i) => <li key={i}>{i}</li>)}</ul>;

/** Open to everyone. Keep this in step with what the app really does. */
export default function Privacy() {
  return (
    <main className="mx-auto grid w-full max-w-[680px] gap-8 px-5 pb-20 pt-8 text-base leading-7 text-ink-2 md:pt-14">
      <Logo className="h-16 w-fit text-accent-ink" />
      <header>
        <h1 className="text-[32px] leading-10 tracking-[-0.03em] text-ink md:text-[40px] md:leading-[48px]">Privacy policy</h1>
        <p className="mt-2 text-ink-3">Akara Spot, Northern Cyprus. Last changed 30 December 2026</p>
      </header>
      <p>This page says what we do with your details when you order from Akara Spot, on WhatsApp, on the order page we send you, or in any other way.</p>
      <Part title="What we keep">
        <List items={["Your name and phone number, as WhatsApp shows them or as you give them to us", "The messages you send to our WhatsApp number, and our answers", "What you ordered, when, and where to bring it, including a location if you send one", "Whether an order is paid, and how much is still owed"]} />
        <p>If you pay online, you type your card or bank details on our payment company&apos;s page. We never see or keep them.</p>
      </Part>
      <Part title="What we use it for">
        <List items={["Taking, preparing and delivering your order", "Answering you, telling you how your order is going, and reminding you once if you leave an order unfinished", "Keeping track of payments and our own accounts"]} />
        <p>We do not sell your details, and we do not use them for other companies&apos; advertising.</p>
      </Part>
      <Part title="Computers help read messages">
        <p>Software answers messages sent to our WhatsApp number, and AI reads them to work out what you would like to order. A person checks every order before we accept it, and you can ask for a person at any time.</p>
      </Part>
      <Part title="Who else handles it">
        <p>These companies handle your details for us, only so that our service works:</p>
        <List items={["WhatsApp, owned by Meta, which carries the messages", "Microsoft Azure, whose AI reads the messages", "Supabase and Vercel, which store our records and run our software, on servers in Ireland", "Resend, which sends order alerts to the Akara Spot office", "Bachs, which takes online payments"]} />
        <p>We may also share details when the law says we must.</p>
      </Part>
      <Part title="How long we keep it">
        <p>We keep orders and messages for as long as we need them to serve you and to keep our accounts. Photos, receipts and voice notes stay with WhatsApp, and we can open them for 7 days. Backup copies are deleted after 30 days.</p>
      </Part>
      <Part title="Your choices">
        <p>You can ask us to show you what we hold about you, to correct it, or to delete it. Send a WhatsApp message to {PHONE}. We may have to keep some payment records, and we will tell you if so.</p>
      </Part>
      <Part title="Changes">
        <p>If we change how we use your details, we will change this page and the date at the top.</p>
      </Part>
    </main>
  );
}
