import { createServerClient } from "@supabase/ssr";
import { isAuthRetryableFetchError } from "@supabase/supabase-js";
import { NextResponse, type NextRequest } from "next/server";
import { LOCK_COOKIE, SESSION_COOKIE } from "@/lib/lock-cookie";
import { SUPABASE_PUBLISHABLE_KEY, SUPABASE_URL } from "@/lib/supabase/env";

const PUBLIC_PATHS = ["/login"];

// Refreshes the Supabase session once per navigation and sends signed-out users to /login.
export async function proxy(request: NextRequest) {
  let response = NextResponse.next({ request });

  const supabase = createServerClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, {
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(cookiesToSet, headers) {
        for (const { name, value } of cookiesToSet) request.cookies.set(name, value);
        response = NextResponse.next({ request });
        for (const { name, value, options } of cookiesToSet) response.cookies.set(name, value, options);
        for (const [key, value] of Object.entries(headers ?? {})) response.headers.set(key, value);
      },
    },
  });

  const { data, error } = await supabase.auth.getClaims();
  const signedIn = Boolean(data?.claims?.sub);
  const isPublic = PUBLIC_PATHS.some((p) => request.nextUrl.pathname.startsWith(p));
  // A session that could not be checked because the connection dropped is not
  // a sign-out. The page checks it again, and if the connection stays down it
  // offers "Try again" instead of the sign-in form. The database still refuses
  // anyone without a valid session, so letting the request on opens nothing.
  const unchecked = isAuthRetryableFetchError(error);

  if (!signedIn && !unchecked && !isPublic) {
    const url = request.nextUrl.clone();
    url.pathname = "/login";
    url.search = "";
    return NextResponse.redirect(url);
  }

  // A locked screen that is loaded again gets the lock in place of the page, so what
  // was on it is not in the source either. Only whole page loads: the open page's own
  // requests go on, because its work is kept behind the lock.
  const lockedFor = request.cookies.get(LOCK_COOKIE)?.value;
  if (!isPublic && lockedFor && lockedFor === request.cookies.get(SESSION_COOKIE)?.value && request.headers.get("sec-fetch-dest") === "document") {
    const url = request.nextUrl.clone();
    url.pathname = "/lock";
    url.search = "";
    const lock = NextResponse.rewrite(url, { request });
    for (const cookie of response.cookies.getAll()) lock.cookies.set(cookie);
    return lock;
  }
  return response;
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|webp|ico)$).*)"],
};
