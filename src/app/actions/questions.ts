"use server";

import Papa from "papaparse";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { getAdminClientForRequest } from "@/lib/admin-authorization";

type QuestionInput = {
  source_id: string;
  prompt: string;
  correct_answer: string;
};

function finishAction(notice: string, roundId?: string): never {
  revalidatePath("/admin");
  revalidatePath("/student");
  const query = new URLSearchParams({ notice });
  if (roundId) query.set("round", roundId);
  redirect(`/admin?${query.toString()}`);
}

async function addQuestionsToRound(
  roundId: string,
  questions: QuestionInput[],
  generateMissingIds = false,
): Promise<string | null> {
  if (!/^[0-9a-f-]{36}$/i.test(roundId)) return "round-error";
  const { supabase } = await getAdminClientForRequest();
  const { data: session, error: sessionError } = await supabase
    .from("test_sessions")
    .select("id, question_ids")
    .eq("id", roundId)
    .maybeSingle();

  if (sessionError || !session) return "round-error";

  const linkedQuestionIds = session.question_ids as string[];
  const { data: linkedQuestions, error: linkedError } = linkedQuestionIds.length
    ? await supabase
        .from("questions")
        .select("source_id")
        .in("id", linkedQuestionIds)
    : { data: [], error: null };

  if (linkedError) return "save-error";

  const usedSourceIds = new Set(
    (linkedQuestions ?? [])
      .map((question) => question.source_id)
      .filter((sourceId): sourceId is string => Boolean(sourceId)),
  );
  let nextGeneratedId =
    Math.max(
      0,
      ...[...usedSourceIds]
        .map((sourceId) => Number(sourceId))
        .filter(Number.isFinite),
    ) + 1;

  const normalizedQuestions = questions.map((question) => {
    if (question.source_id || !generateMissingIds) return question;
    const generated = { ...question, source_id: String(nextGeneratedId) };
    nextGeneratedId += 1;
    return generated;
  });

  const sourceIds = normalizedQuestions.map((question) => question.source_id);
  if (
    sourceIds.some((sourceId) => !sourceId) ||
    new Set(sourceIds).size !== sourceIds.length ||
    sourceIds.some((sourceId) => usedSourceIds.has(sourceId))
  ) {
    return "duplicate-id";
  }

  const { data: inserted, error: insertError } = await supabase
    .from("questions")
    .insert(
      normalizedQuestions.map((question) => ({
        source_id: question.source_id,
        prompt: question.prompt,
        correct_answer: question.correct_answer,
        reading: "",
        writing: "",
        hint: null,
        is_active: true,
      })),
    )
    .select("id");

  if (insertError || !inserted) return "save-error";

  const { error: linkError } = await supabase
    .from("test_sessions")
    .update({
      question_ids: [...linkedQuestionIds, ...inserted.map((row) => row.id)],
    })
    .eq("id", roundId);

  if (linkError) {
    await supabase
      .from("questions")
      .delete()
      .in(
        "id",
        inserted.map((row) => row.id),
      );
    return "save-error";
  }

  return null;
}

export async function createQuestion(formData: FormData) {
  const roundId = String(formData.get("round_id") ?? "");
  const prompt = String(formData.get("prompt") ?? "").trim();
  const correctAnswer = String(formData.get("correct_answer") ?? "").trim();

  if (
    !prompt ||
    !correctAnswer ||
    prompt.length > 1000 ||
    correctAnswer.length > 500
  ) {
    finishAction("invalid", roundId);
  }

  const error = await addQuestionsToRound(
    roundId,
    [{ source_id: "", prompt, correct_answer: correctAnswer }],
    true,
  );
  finishAction(error ?? "created", roundId);
}

export async function updateQuestion(formData: FormData) {
  const roundId = String(formData.get("round_id") ?? "");
  const id = String(formData.get("id") ?? "");
  const sourceId = String(formData.get("source_id") ?? "").trim();
  const prompt = String(formData.get("prompt") ?? "").trim();
  const correctAnswer = String(formData.get("correct_answer") ?? "").trim();
  if (
    !/^[0-9a-f-]{36}$/i.test(id) ||
    !sourceId ||
    !prompt ||
    !correctAnswer ||
    prompt.length > 1000 ||
    correctAnswer.length > 500
  ) {
    finishAction("invalid", roundId);
  }

  const { supabase } = await getAdminClientForRequest();
  const { error } = await supabase
    .from("questions")
    .update({ source_id: sourceId, prompt, correct_answer: correctAnswer })
    .eq("id", id);
  finishAction(error ? "save-error" : "updated", roundId);
}

export async function setQuestionActive(formData: FormData) {
  const roundId = String(formData.get("round_id") ?? "");
  const id = String(formData.get("id") ?? "");
  const isActive = formData.get("is_active") === "true";
  if (!/^[0-9a-f-]{36}$/i.test(id)) finishAction("invalid", roundId);

  const { supabase } = await getAdminClientForRequest();
  const { error } = await supabase
    .from("questions")
    .update({ is_active: isActive })
    .eq("id", id);
  finishAction(
    error ? "save-error" : isActive ? "restored" : "archived",
    roundId,
  );
}

const headerAliases: Record<string, string> = {
  id: "source_id",
  番号: "source_id",
  問題番号: "source_id",
  問題: "prompt",
  問題文: "prompt",
  正解: "correct_answer",
  答え: "correct_answer",
};

export async function importQuestions(formData: FormData) {
  const roundId = String(formData.get("round_id") ?? "");
  const file = formData.get("csv_file");
  if (!(file instanceof File) || file.size === 0 || file.size > 2_000_000) {
    finishAction("csv-file-error", roundId);
  }

  const parsed = Papa.parse<Record<string, string>>(await file.text(), {
    header: true,
    skipEmptyLines: "greedy",
    transformHeader(header) {
      const normalized = header
        .replace(/^\uFEFF/, "")
        .trim()
        .toLowerCase();
      return headerAliases[normalized] ?? normalized;
    },
  });

  const headers = new Set(parsed.meta.fields ?? []);
  if (
    parsed.errors.length > 0 ||
    !["source_id", "prompt", "correct_answer"].every((field) =>
      headers.has(field),
    )
  ) {
    finishAction("csv-format-error", roundId);
  }

  const questions = parsed.data.map((row) => ({
    source_id: String(row.source_id ?? "").trim(),
    prompt: String(row.prompt ?? "").trim(),
    correct_answer: String(row.correct_answer ?? "").trim(),
    is_active: true,
  }));

  if (
    questions.length === 0 ||
    questions.length > 5000 ||
    new Set(questions.map((question) => question.source_id)).size !==
      questions.length ||
    questions.some(
      (question) =>
        !question.source_id ||
        question.source_id.length > 100 ||
        !question.prompt ||
        !question.correct_answer ||
        question.prompt.length > 1000 ||
        question.correct_answer.length > 500,
    )
  ) {
    finishAction("csv-row-error", roundId);
  }

  const error = await addQuestionsToRound(roundId, questions);
  finishAction(error ?? "imported", roundId);
}
