"use server";

import { randomInt } from "node:crypto";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { getAdminClientForRequest } from "@/lib/admin-authorization";

function finishAction(notice: string, roundId?: string): never {
  revalidatePath("/admin");
  revalidatePath("/student");
  const query = new URLSearchParams({ notice });
  if (roundId) query.set("round", roundId);
  redirect(`/admin?${query.toString()}`);
}

export async function createTestSession(formData: FormData) {
  const title = String(formData.get("title") ?? "").trim();
  const studentId = String(formData.get("assigned_student") ?? "");

  if (!title || title.length > 80 || !/^[0-9a-f-]{36}$/i.test(studentId)) {
    finishAction("round-invalid");
  }

  const { supabase, userId } = await getAdminClientForRequest();
  const { data: student } = await supabase
    .from("profiles")
    .select("id")
    .eq("id", studentId)
    .eq("role", "student")
    .maybeSingle();

  if (!student) finishAction("round-student-error");

  const { data: session, error } = await supabase
    .from("test_sessions")
    .insert({
      title,
      assigned_student: studentId,
      question_ids: [],
      created_by: userId,
    })
    .select("id")
    .single();

  finishAction(error ? "round-save-error" : "round-created", session?.id);
}

export async function createPrintFromRound(formData: FormData) {
  const roundId = String(formData.get("round_id") ?? "");
  if (!/^[0-9a-f-]{36}$/i.test(roundId)) {
    finishAction("round-invalid");
  }

  const { supabase, userId } = await getAdminClientForRequest();
  const { data: round, error: roundError } = await supabase
    .from("test_sessions")
    .select("id, title, assigned_student, parent_session_id, question_ids")
    .eq("id", roundId)
    .is("parent_session_id", null)
    .maybeSingle();

  if (roundError || !round) finishAction("round-error", roundId);

  const poolIds = round.question_ids as string[];
  const { data: activeQuestions, error: questionsError } = poolIds.length
    ? await supabase
        .from("questions")
        .select("id")
        .eq("is_active", true)
        .in("id", poolIds)
    : { data: [], error: null };

  if (questionsError) finishAction("print-save-error", roundId);
  if ((activeQuestions?.length ?? 0) < 50) {
    finishAction("print-not-enough", roundId);
  }

  const { data: existingPrints, error: printsError } = await supabase
    .from("test_sessions")
    .select("print_no")
    .eq("parent_session_id", roundId);

  if (printsError) finishAction("print-save-error", roundId);

  const printNo =
    Math.max(0, ...(existingPrints ?? []).map((print) => print.print_no ?? 0)) +
    1;
  const randomizedIds = (activeQuestions ?? []).map((question) => question.id);
  for (let index = randomizedIds.length - 1; index > 0; index -= 1) {
    const swapIndex = randomInt(index + 1);
    [randomizedIds[index], randomizedIds[swapIndex]] = [
      randomizedIds[swapIndex],
      randomizedIds[index],
    ];
  }
  const selectedIds = randomizedIds.slice(0, 50);

  const { error } = await supabase.from("test_sessions").insert({
    title: round.title,
    assigned_student: round.assigned_student,
    parent_session_id: round.id,
    print_no: printNo,
    question_ids: selectedIds,
    created_by: userId,
  });

  finishAction(error ? "print-save-error" : "print-created", roundId);
}
