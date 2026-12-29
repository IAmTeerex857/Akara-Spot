import { type Debt, count, sum } from "../calc.ts";
import { lira } from "../money.ts";
import { ROLES, type Role } from "../types.ts";
import { type Email, oneLine } from "./template.ts";

const roleName = (r: Role) => ROLES.find((x) => x.id === r)!.label;
const first = (name: string) => oneLine(name).split(" ")[0];
const CAN: Record<Role, string> = {
  owner: "You can see and change everything: orders, money, prices, the team and backups.",
  staff: "You can add orders, customers, markets and expenses, and look after drivers and their routes.",
  driver: "You can see your routes, tick off each store and log what you delivered. If there is no signal, your run waits on your phone and sends itself later.",
};
const LINK_LIFE = "This button works once, for 24 hours. If it runs out, use Forgot password on the sign-in page.";

export const welcome = (v: { name: string; email: string; role: Role; link: string }): Email => ({
  subject: `Welcome to Akara Spot, ${first(v.name)}`,
  preview: "Choose a password to sign in",
  title: `Welcome to Akara Spot, ${first(v.name)}.`,
  subtitle: "Choose a password to sign in.",
  lead: "You have been added to the Akara Spot admin, where we keep orders, deliveries and money.",
  button: { label: "Choose your password", href: v.link },
  under: LINK_LIFE,
  section: { title: "Your login", text: CAN[v.role], facts: [{ value: roleName(v.role), label: "your role" }, { value: v.email, label: "the email you sign in with" }] },
  why: "You got this because the owner added you to the team. If you were not expecting it, you can ignore it.",
});
export const newPassword = (v: { name: string; link: string }): Email => ({
  subject: "Choose a new Akara Spot password",
  preview: "The link works once, for 24 hours",
  title: "Choose a new password.",
  subtitle: "Then you are back in.",
  lead: `Hello ${first(v.name)}, use this button to choose a new password for Akara Spot.`,
  more: "Your old password keeps working until you do.",
  button: { label: "Choose a new password", href: v.link },
  under: LINK_LIFE,
  why: "You got this because a new password was asked for. If it was not you, ignore it and nothing changes.",
});
export const passwordChanged = (v: { name: string; by: "you" | "owner"; site: string }): Email => ({
  subject: "Your Akara Spot password was changed",
  preview: "If this was not you, choose a new one now",
  title: "Your password was changed.",
  subtitle: v.by === "you" ? "If that was you, all is well." : "The owner set a new one for you.",
  lead: v.by === "you" ? `Hello ${first(v.name)}, the password for your Akara Spot login was just changed.` : `Hello ${first(v.name)}, the owner just set a new password for your Akara Spot login. Ask them for it, or choose your own.`,
  more: v.by === "you" ? "If it was not you, choose a new password now and tell the owner." : undefined,
  button: { label: "Choose a new password", href: `${v.site}/forgot` },
  why: "We send this every time a password changes, so a change you did not make gets noticed.",
});
export const roleChanged = (v: { name: string; from: Role; to: Role; site: string }): Email => ({
  subject: `Your Akara Spot role is now ${roleName(v.to)}`,
  preview: `It was ${roleName(v.from)} before`,
  title: `You are now ${roleName(v.to)}.`,
  subtitle: "Your password stays the same.",
  lead: `Hello ${first(v.name)}, the owner changed your role on Akara Spot. ${CAN[v.to]}`,
  button: { label: "Open Akara Spot", href: v.site },
  section: { title: "What changed", facts: [{ value: roleName(v.from), label: "before" }, { value: roleName(v.to), label: "now" }] },
  why: "We send this when a role changes. If it looks wrong, ask the owner.",
});

const SHOWN = 25;
const age = (days: number) => (days <= 0 ? "today" : count(days, "day"));
export function whoOwes(debts: Debt[], site: string): Email {
  const total = sum(debts.map((d) => d.owed));
  const orders = sum(debts.map((d) => d.orders));
  const oldest = Math.max(...debts.map((d) => d.days));
  const rest = debts.slice(SHOWN);
  return {
    subject: `${lira(total)} still owed to Akara Spot`,
    preview: `${count(debts.length, "buyer")}, ${count(orders, "order")}`,
    title: `${lira(total)} is still owed.`,
    subtitle: `${count(orders, "unpaid order")} from ${count(debts.length, "buyer")}.`,
    lead: "This is everyone with an unpaid order this morning, biggest debt first.",
    button: { label: "See unpaid orders", href: `${site}/orders?status=pending` },
    section: {
      title: "Who owes", facts: [{ value: lira(total), label: "owed in all" }, { value: age(oldest), label: "oldest unpaid order" }],
      lines: debts.slice(0, SHOWN).map((d) => ({ name: d.party, note: `${count(d.orders, "order")}, oldest ${d.days <= 0 ? "from today" : `${age(d.days)} ago`}`, value: lira(d.owed) })),
      after: rest.length ? `And ${count(rest.length, "more buyer")} owing ${lira(sum(rest.map((d) => d.owed)))}.` : undefined,
    },
    why: "You get this every Monday morning because you are an owner. Nothing is sent when nobody owes.",
  };
}
