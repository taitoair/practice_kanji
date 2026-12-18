"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { getAdminClientForRequest } from "@/lib/admin-authorization";

export async function updateLearnerDisplayName(formData: FormData) {
  const learnerId = String(formData.get("learner_id") ?? "");
  const displayName = String(formData.get("display_name") ?? "").trim();
  const roundId = String(formData.get("round_id") ?? "");

  const query = new URLSearchParams({ notice: "learner-name-invalid" });
  if (roundId) query.set("round", roundId);

  if (
    !/^[0-9a-f-]{36}$/i.test(learnerId) ||
    !displayName ||
    displayName.length > 80
  ) {
    redirect(`/admin?${query.toString()}`);
  }

  const { supabase } = await getAdminClientForRequest();
  const { error } = await supabase
    .from("profiles")
    .update({ display_name: displayName })
    .eq("id", learnerId)
    .eq("role", "student");

  revalidatePath("/admin");
  revalidatePath("/student");
  const result = new URLSearchParams({
    notice: error ? "learner-name-error" : "learner-name-updated",
  });
  if (roundId) result.set("round", roundId);
  redirect(`/admin?${result.toString()}`);
}
