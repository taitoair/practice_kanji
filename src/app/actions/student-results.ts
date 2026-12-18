"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";

async function getStudentSession(sessionId: string) {
  if (!/^[0-9a-f-]{36}$/i.test(sessionId)) {
    return null;
  }

  const supabase = await createClient();
  const { data: claimsData, error: claimsError } =
    await supabase.auth.getClaims();
  const studentId = claimsData?.claims?.sub;

  if (claimsError || typeof studentId !== "string") {
    return null;
  }

  const { data: profile } = await supabase
    .from("profiles")
    .select("role")
    .eq("id", studentId)
    .maybeSingle();

  if (profile?.role !== "student") {
    return null;
  }

  const { data: session } = await supabase
    .from("test_sessions")
    .select("id, question_ids")
    .eq("id", sessionId)
    .eq("assigned_student", studentId)
    .maybeSingle();

  if (!session) {
    return null;
  }

  return {
    supabase,
    studentId,
    questionIds: session.question_ids as string[],
  };
}

export async function saveWrongQuestions(
  sessionId: string,
  formData: FormData,
): Promise<never> {
  const returnToAnswers = formData.get("return_to") === "answers";
  const resultPath = returnToAnswers
    ? `/tests/${sessionId}/answers`
    : `/tests/${sessionId}`;
  const access = await getStudentSession(sessionId);
  if (!access) redirect("/");

  const selectedIds = formData
    .getAll("question_ids")
    .filter((value): value is string => typeof value === "string");
  const selected = new Set(selectedIds);

  if (
    selected.size !== selectedIds.length ||
    [...selected].some((id) => !access.questionIds.includes(id))
  ) {
    redirect(`${resultPath}?saved=0`);
  }

  const { data: resultRows, error: resultReadError } = await access.supabase
    .from("test_results")
    .select("question_id")
    .eq("session_id", sessionId)
    .eq("student_id", access.studentId)
    .in("question_id", access.questionIds);

  if (resultReadError) redirect(`${resultPath}?saved=0`);

  const existingIds = new Set((resultRows ?? []).map((row) => row.question_id));
  const selectedExistingIds = [...selected].filter((id) => existingIds.has(id));
  const selectedNewIds = [...selected].filter((id) => !existingIds.has(id));
  const uncheckedExistingIds = [...existingIds].filter(
    (id) => !selected.has(id),
  );

  if (selectedNewIds.length > 0) {
    const { error } = await access.supabase.from("test_results").insert(
      selectedNewIds.map((questionId) => ({
        session_id: sessionId,
        question_id: questionId,
        student_id: access.studentId,
        marked_wrong: true,
      })),
    );

    if (error) redirect(`${resultPath}?saved=0`);
  }

  if (selectedExistingIds.length > 0) {
    const { error } = await access.supabase
      .from("test_results")
      .update({ marked_wrong: true })
      .eq("session_id", sessionId)
      .eq("student_id", access.studentId)
      .in("question_id", selectedExistingIds);

    if (error) redirect(`${resultPath}?saved=0`);
  }

  if (uncheckedExistingIds.length > 0) {
    const { error } = await access.supabase
      .from("test_results")
      .update({ marked_wrong: false })
      .eq("session_id", sessionId)
      .eq("student_id", access.studentId)
      .in("question_id", uncheckedExistingIds);

    if (error) redirect(`${resultPath}?saved=0`);
  }

  revalidatePath("/student");
  revalidatePath("/student/review");
  revalidatePath(`/tests/${sessionId}`);
  redirect(`${resultPath}?saved=1`);
}

export async function revealCorrectAnswer(
  sessionId: string,
  questionId: string,
): Promise<{ answer: string } | { error: string }> {
  const access = await getStudentSession(sessionId);
  if (!access || !access.questionIds.includes(questionId)) {
    return { error: "この問題の答えを表示できません。" };
  }

  const supabase = createAdminClient();
  const { data, error } = await supabase
    .from("questions")
    .select("correct_answer")
    .eq("id", questionId)
    .maybeSingle();

  if (error || !data) {
    return { error: "答えを取得できませんでした。" };
  }

  return { answer: data.correct_answer };
}
