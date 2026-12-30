import { createServerClient } from "@supabase/ssr";
import { type NextRequest, NextResponse } from "next/server";
import { SUPABASE_KEY, SUPABASE_URL, configured } from "@/lib/supabase/config";

/** Every page needs a signed-in person, apart from the ones for getting signed in. The weekly email, the reminders, WhatsApp and Bachs check their own secrets. What each role may see is decided by the app layout and the database. */
export async function proxy(request: NextRequest) {
  const path = request.nextUrl.pathname;
  // Anyone may read the privacy policy, customers have a secret link to their order page, and someone may open their password link while another login is active on the device.
  if (path === "/set-password" || path === "/privacy" || path.startsWith("/order/")) return NextResponse.next({ request });
  const guest = path === "/login" || path === "/forgot";
  let response = NextResponse.next({ request });
  let signedIn = false;

  if (configured) {
    const supabase = createServerClient(SUPABASE_URL, SUPABASE_KEY, {
      cookies: {
        getAll: () => request.cookies.getAll(),
        setAll: (list) => {
          list.forEach(({ name, value }) => request.cookies.set(name, value));
          response = NextResponse.next({ request });
          list.forEach(({ name, value, options }) => response.cookies.set(name, value, options));
        },
      },
    });
    const { data } = await supabase.auth.getClaims();
    signedIn = Boolean(data?.claims?.sub);
  }

  if (signedIn === guest) {
    const url = request.nextUrl.clone();
    url.pathname = guest ? "/" : "/login";
    url.search = "";
    const redirect = NextResponse.redirect(url);
    response.cookies.getAll().forEach((c) => redirect.cookies.set(c));
    return redirect;
  }
  return response;
}

export const config = { matcher: ["/((?!api/weekly-owed$|api/remind$|api/whatsapp$|api/bachs$|_next/static|_next/image|brand/|menu/|icon.svg$|apple-icon.png$|opengraph-image.png$|favicon.ico$|manifest.webmanifest$).*)"] };
