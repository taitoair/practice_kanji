import { redirect } from "next/navigation";
import { connection } from "next/server";
import { createClient } from "@/lib/supabase/server";

export type UserProfile = {
  id: string;
  display_name: string;
  role: "admin" | "student";
};

export async function getCurrentProfile(): Promise<UserProfile | null> {
  await connection();
  const supabase = await createClient();
  const { data: claimsData, error: claimsError } =
    await supabase.auth.getClaims();
  const userId = claimsData?.claims?.sub;

  if (claimsError || typeof userId !== "string") {
    return null;
  }

  const { data: profile } = await supabase
    .from("profiles")
    .select("id, display_name, role")
    .eq("id", userId)
    .maybeSingle();

  if (!profile || (profile.role !== "admin" && profile.role !== "student")) {
    return null;
  }

  return profile;
}

export async function requireRole(role: UserProfile["role"]) {
  const profile = await getCurrentProfile();

  if (!profile) {
    redirect("/");
  }

  if (profile.role !== role) {
    redirect(`/${profile.role}`);
  }

  return profile;
}
