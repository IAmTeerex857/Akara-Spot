import { remind } from "@/lib/chat-worker";
import { onTime } from "@/lib/on-time";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

/** The database calls this every ten minutes, but only while someone is due a reminder. */
export async function POST(request: Request) {
  if (!onTime(request)) return new Response("Not allowed", { status: 401 });
  try {
    return Response.json({ reminded: await remind() });
  } catch (e) {
    console.error("remind:", e instanceof Error ? e.message : "unknown error");
    return new Response("Try again", { status: 500 });
  }
}
