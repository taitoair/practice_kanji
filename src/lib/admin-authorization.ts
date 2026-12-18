import "server-only";

import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";

export async function getAdminClientForRequest() {
  const sessionClient = await createClient();
  const { data: claimsData, error: claimsError } =
    await sessionClient.auth.getClaims();
  const userId = claimsData?.claims?.sub;

  if (claimsError || typeof userId !== "string") {
    redirect("/");
  }

  const { data: profile } = await sessionClient
    .from("profiles")
    .select("role")
    .eq("id", userId)
    .maybeSingle();

  if (profile?.role !== "admin") {
    redirect("/student");
  }

  return {
    supabase: createAdminClient(),
    userId,
  };
}
