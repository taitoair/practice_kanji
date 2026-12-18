import { Suspense } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { saveWrongQuestions } from "@/app/actions/student-results";
import { PrintButton } from "@/components/print-button";
import { requireRole } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import { getTestQuestionOrder } from "@/lib/test-order";

type AnswersPageProps = {
  params: Promise<{ sessionId: string }>;
  searchParams: Promise<{ saved?: string | string[] }>;
};

type AnswerQuestion = {
  id: string;
  prompt: string;
  correct_answer: string;
};

export default function TestAnswersPage({
  params,
  searchParams,
}: AnswersPageProps) {
  return (
    <Suspense
      fallback={
        <main className="auth-loading">解答ページを準備しています…</main>
      }
    >
      <TestAnswersContent params={params} searchParams={searchParams} />
    </Suspense>
  );
}

async function TestAnswersContent({ params, searchParams }: AnswersPageProps) {
  const [{ sessionId }, search, profile] = await Promise.all([
    params,
    searchParams,
    requireRole("student"),
  ]);
  const sessionClient = await createClient();
  const { data: session } = await sessionClient
    .from("test_sessions")
    .select("id, title, parent_session_id, print_no, question_ids")
    .eq("id", sessionId)
    .eq("assigned_student", profile.id)
    .maybeSingle();

  if (!session || !session.parent_session_id || !session.print_no) notFound();

  const questionIds = getTestQuestionOrder(
    session.id,
    session.question_ids as string[],
  );
  const [answerResult, resultResult] = await Promise.all([
    questionIds.length
      ? createAdminClient()
          .from("questions")
          .select("id, prompt, correct_answer")
          .in("id", questionIds)
      : Promise.resolve({ data: [] }),
    sessionClient
      .from("test_results")
      .select("question_id, marked_wrong")
      .eq("session_id", session.id)
      .eq("student_id", profile.id),
  ]);
  const answersById = new Map(
    ((answerResult.data ?? []) as AnswerQuestion[]).map((question) => [
      question.id,
      question,
    ]),
  );
  const questions = questionIds.flatMap((id) => {
    const question = answersById.get(id);
    return question ? [question] : [];
  });
  const wrongIds = new Set(
    (resultResult.data ?? [])
      .filter((result) => result.marked_wrong)
      .map((result) => result.question_id),
  );
  const saved = Array.isArray(search.saved) ? search.saved[0] : search.saved;
  const isCompleteTest = questionIds.length === 50 && questions.length === 50;
  const pageQuestions = isCompleteTest
    ? [questions.slice(0, 25), questions.slice(25, 50)]
    : [questions];

  return (
    <main
      className={`print-page-shell${isCompleteTest ? "" : " screen-only-answer"}`}
    >
      <div className="print-toolbar">
        <Link className="back-link" href={`/tests/${session.id}/print`}>
          ← このプリントの問題へ戻る
        </Link>
        {isCompleteTest ? <PrintButton /> : null}
      </div>
      {!isCompleteTest ? (
        <p className="print-requirement-notice">
          この回は {questions.length}{" "}
          問です。解答の確認と間違い保存はできますが、50問未満の解答ページは印刷対象外です。
        </p>
      ) : null}
      {saved === "1" ? (
        <p className="admin-notice print-notice" role="status">
          間違えた問題を保存しました。復習一覧に追加されています。
        </p>
      ) : null}
      {saved === "0" ? (
        <p
          className="admin-notice admin-notice-error print-notice"
          role="alert"
        >
          保存できませんでした。もう一度お試しください。
        </p>
      ) : null}
      <form action={saveWrongQuestions.bind(null, session.id)}>
        <input name="return_to" type="hidden" value="answers" />
        {pageQuestions.map((page, pageIndex) => {
          const columns = isCompleteTest
            ? [page.slice(0, 13), page.slice(13, 25)]
            : [
                page.slice(0, Math.ceil(page.length / 2)),
                page.slice(Math.ceil(page.length / 2)),
              ];
          const pageStart = pageIndex * 25;

          return (
            <article
              className={`print-sheet${isCompleteTest ? " print-sheet-page" : " answer-screen-only"} answer-sheet`}
              key={pageIndex}
            >
              <p className="print-kicker">
                答え合わせ · プリント No.{session.print_no} ·{" "}
                {isCompleteTest ? `${pageIndex + 1} / 2` : "確認用"}
              </p>
              <h1>
                {session.title} · No.{session.print_no}
              </h1>
              <p className="answers-instructions">
                自分の答えと正解を比べ、間違えた問題にチェックしてください。
              </p>
              <div className="print-question-columns answer-question-columns">
                {columns.map((column, columnIndex) => (
                  <ol
                    className="print-question-column answer-question-column"
                    key={columnIndex}
                  >
                    {column.map((question, index) => {
                      const number =
                        pageStart +
                        (columnIndex === 0
                          ? index
                          : (isCompleteTest ? 13 : columns[0].length) + index) +
                        1;
                      return (
                        <li className="answer-question" key={question.id}>
                          <span className="print-question-number">
                            {number}.
                          </span>
                          <div className="answer-question-content">
                            <p className="answer-prompt">{question.prompt}</p>
                            <p className="answer-key">
                              正解 <strong>{question.correct_answer}</strong>
                            </p>
                          </div>
                          <label className="answer-wrong-check">
                            <input
                              defaultChecked={wrongIds.has(question.id)}
                              name="question_ids"
                              type="checkbox"
                              value={question.id}
                            />
                            <span>間違い</span>
                          </label>
                        </li>
                      );
                    })}
                  </ol>
                ))}
              </div>
            </article>
          );
        })}
        <div className="print-actions">
          <button className="admin-primary-button" type="submit">
            間違いを保存して復習へ
          </button>
        </div>
      </form>
    </main>
  );
}
