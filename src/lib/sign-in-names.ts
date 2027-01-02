import "server-only";
import { supabaseAdmin } from "@/lib/supabase/admin";
import type { UserRow } from "@/components/app/users-panel";

/**
 * What each person types to sign in: an admin's email, a counter login's username.
 * Emails live with the auth service, so only pass rows the reader's own session
 * returned; row security has then already said they may see these people.
 */
export async function withSignInNames(users: Omit<UserRow, "signsInWith">[]): Promise<UserRow[]> {
  const admin = supabaseAdmin();
  return Promise.all(users.map(async (u) => {
    if (u.role === "staff") return { ...u, signsInWith: u.username };
    const { data } = await admin.auth.admin.getUserById(u.user_id);
    return { ...u, signsInWith: data.user?.email ?? u.username };
  }));
}
