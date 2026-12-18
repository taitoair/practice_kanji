import { Suspense } from "react";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { PrintButton } from "@/components/print-button";
import { getCurrentProfile } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import { getTestQuestionOrder } from "@/lib/test-order";

type PrintPageProps = {
  params: Promise<{ sessionId: string }>;
};

type PrintQuestion = {
  id: string;
  prompt: string;
};

export default function TestPrintPage({ params }: PrintPageProps) {
  return (
    <Suspense
      fallback={<main className="auth-loading">問題用紙を準備しています…</main>}
    >
      <TestPrintContent params={params} />
    </Suspense>
  );
}

async function TestPrintContent({ params }: PrintPageProps) {
  const [{ sessionId }, profile] = await Promise.all([
    params,
    getCurrentProfile(),
  ]);
  if (!profile) redirect("/");

  const supabase =
    profile.role === "admin" ? createAdminClient() : await createClient();
  const { data: session } = await supabase
    .from("test_sessions")
    .select(
      "id, title, assigned_student, parent_session_id, print_no, question_ids",
    )
    .eq("id", sessionId)
    .maybeSingle();

  if (
    !session ||
    !session.parent_session_id ||
    !session.print_no ||
    (profile.role === "student" && session.assigned_student !== profile.id)
  ) {
    notFound();
  }

  let learnerName = profile.role === "student" ? profile.display_name : "";
  if (profile.role === "admin") {
    const { data: learner } = await supabase
      .from("profiles")
      .select("display_name")
      .eq("id", session.assigned_student)
      .maybeSingle();
    learnerName = learner?.display_name ?? "";
  }

  const questionIds = getTestQuestionOrder(
    session.id,
    session.question_ids as string[],
  );
  const { data } = questionIds.length
    ? await supabase
        .from("questions")
        .select("id, prompt")
        .in("id", questionIds)
    : { data: [] };
  const questionsById = new Map(
    ((data ?? []) as PrintQuestion[]).map((question) => [
      question.id,
      question,
    ]),
  );
  const questions = questionIds.flatMap((id) => {
    const question = questionsById.get(id);
    return question ? [question] : [];
  });
  const isCompleteTest = questionIds.length === 50 && questions.length === 50;
  const pages = isCompleteTest
    ? [questions.slice(0, 25), questions.slice(25, 50)]
    : [];

  return (
    <main className="print-page-shell">
      <div className="print-toolbar">
        <Link
          className="back-link"
          href={`/tests/${session.parent_session_id}`}
        >
          ← プリント一覧に戻る
        </Link>
        {isCompleteTest ? <PrintButton /> : null}
      </div>
      {isCompleteTest ? (
        pages.map((pageQuestions, pageIndex) => {
          const pageStart = pageIndex * 25;
          const columns = [
            pageQuestions.slice(0, 13),
            pageQuestions.slice(13, 25),
          ];

          return (
            <article className="print-sheet print-sheet-page" key={pageIndex}>
              <p className="print-kicker">
                漢字テスト · プリント No.{session.print_no} · {pageIndex + 1} /
                2
              </p>
              <h1>
                {session.title} · No.{session.print_no}
              </h1>
              <div className="print-student-fields">
                <span>名前</span>
                {learnerName ? (
                  <strong className="print-learner-name">{learnerName}</strong>
                ) : (
                  <i />
                )}
                <span>日付</span>
                <i />
                <span>点数</span>
                <i />
              </div>
              <div className="print-question-columns">
                {columns.map((column, columnIndex) => (
                  <ol className="print-question-column" key={columnIndex}>
                    {column.map((question, index) => {
                      const number =
                        pageStart +
                        (columnIndex === 0 ? index : 13 + index) +
                        1;
                      return (
                        <li className="print-question" key={question.id}>
                          <span className="print-question-number">
                            {number}.
                          </span>
                          <div className="print-question-content">
                            <p>{question.prompt}</p>
                            <div className="print-answer-line" />
                          </div>
                        </li>
                      );
                    })}
                  </ol>
                ))}
              </div>
            </article>
          );
        })
      ) : (
        <section className="print-sheet print-requirement">
          <p className="print-kicker">漢字テスト</p>
          <h1>
            {session.title} · プリント No.{session.print_no}
          </h1>
          <p>50問プリントには50問の登録が必要です。</p>
          <p>
            この回は {questions.length}{" "}
            問です。管理者に問題を追加して回を作り直してください。
          </p>
        </section>
      )}
    </main>
  );
}
