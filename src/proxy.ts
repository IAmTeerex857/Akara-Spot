import { createServerClient } from "@supabase/ssr";
import { type NextRequest, NextResponse } from "next/server";
import { SUPABASE_KEY, SUPABASE_URL, configured, isOwner } from "@/lib/supabase/config";

/** Every page needs a signed-in owner. Without one, or without Supabase settings, only /login opens. */
export async function proxy(request: NextRequest) {
  const atLogin = request.nextUrl.pathname === "/login";
  let response = NextResponse.next({ request });
  let owner = false;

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
    owner = isOwner(data?.claims);
  }

  if (owner === atLogin) {
    const url = request.nextUrl.clone();
    url.pathname = atLogin ? "/" : "/login";
    url.search = "";
    const redirect = NextResponse.redirect(url);
    response.cookies.getAll().forEach((c) => redirect.cookies.set(c));
    return redirect;
  }
  return response;
}

export const config = { matcher: ["/((?!_next/static|_next/image|brand/|icon.svg$|apple-icon.png$|opengraph-image.png$|favicon.ico$|manifest.webmanifest$).*)"] };
