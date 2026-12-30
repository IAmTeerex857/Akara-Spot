import type { Metadata } from "next";
import { openPage } from "@/lib/chat-worker";
import { Finished, OrderPage } from "./form";

export const dynamic = "force-dynamic";
export const maxDuration = 30;
// The address of this page is private to one customer, so it is never passed on to another site.
export const metadata: Metadata = { title: { absolute: "Order from Akara Spot" }, description: "Nigerian bread, pies and rolls in Lefkoşa, open 24 hours.", referrer: "no-referrer", openGraph: { title: "Order from Akara Spot", description: "Nigerian bread, pies and rolls in Lefkoşa, open 24 hours." } };

export default async function Page({ params }: { params: Promise<{ key: string }> }) {
  const { key } = await params;
  const now = await openPage(key);
  if (now.state !== "open") return <Finished state={now.state} />;
  const { shop, cart } = now, before = shop.before;
  // What they already chose in the chat comes first, then what we know from last time.
  const area = cart?.area ?? shop.areas.find((a) => a.name === before?.area);
  return (
    <OrderPage id={key} name={shop.name} products={shop.products} areas={shop.areas} bank={shop.bank} link={shop.link} last={before?.items ?? []}
      start={{ items: cart?.items ?? [], how: cart?.how ?? before?.how, area: area?.id, address: cart?.address ?? before?.address ?? "", place: cart?.address ? cart.place : before?.place, pay: cart?.pay ?? before?.pay }} />
  );
}
