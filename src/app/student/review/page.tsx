import { Suspense } from "react";
import Link from "next/link";
import { SignOutButton } from "@/components/sign-out-button";
import {
  QuestionReviewCard,
  type ReviewQuestion,
} from "@/components/question-review-card";
import { requireRole } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";

type WrongResult = {
  session_id: string;
  question_id: string;
  updated_at: string;
};

type ReviewSession = {
  id: string;
  title: string;
  parent_session_id: string | null;
  print_no: number | null;
};

export default function WrongAnswersPage() {
  return (
    <Suspense
      fallback={
        <main className="auth-loading">復習問題を読み込んでいます…</main>
      }
    >
      <WrongAnswersContent />
    </Suspense>
  );
}

async function WrongAnswersContent() {
  const profile = await requireRole("student");
  const supabase = await createClient();
  const { data: resultRows } = await supabase
    .from("test_results")
    .select("session_id, question_id, updated_at")
    .eq("student_id", profile.id)
    .eq("marked_wrong", true)
    .order("updated_at", { ascending: false });

  const sessionIds = [
    ...new Set((resultRows ?? []).map((result) => result.session_id)),
  ];
  const { data: sessionRows } = sessionIds.length
    ? await supabase
        .from("test_sessions")
        .select("id, title, parent_session_id, print_no")
        .in("id", sessionIds)
    : { data: [] };
  const sessionsById = new Map(
    ((sessionRows ?? []) as ReviewSession[]).map((session) => [
      session.id,
      session,
    ]),
  );
  const uniqueResults = new Map<string, WrongResult>();
  for (const result of resultRows ?? []) {
    uniqueResults.set(`${result.session_id}:${result.question_id}`, result);
  }

  const results = [...uniqueResults.values()];
  const questionIds = [...new Set(results.map((result) => result.question_id))];
  const { data: questionRows } = questionIds.length
    ? await supabase
        .from("questions")
        .select("id, prompt")
        .in("id", questionIds)
    : { data: [] };
  const questionsById = new Map(
    ((questionRows ?? []) as ReviewQuestion[]).map((question) => [
      question.id,
      question,
    ]),
  );
  const questionBySession = results.flatMap((result) => {
    const questionId = result.question_id;
    const question = questionsById.get(questionId);
    const session = sessionsById.get(result.session_id);
    return question && session
      ? [
          {
            question,
            sessionId: result.session_id,
            sessionTitle: session.title,
          },
        ]
      : [];
  });
  const reviewGroups = sessionIds.flatMap((sessionId) => {
    const session = sessionsById.get(sessionId);
    const groupQuestions = questionBySession.filter(
      (item) => item.sessionId === sessionId,
    );
    return session && groupQuestions.length
      ? [{ session, questions: groupQuestions }]
      : [];
  });

  return (
    <main className="dashboard-shell">
      <header className="dashboard-header">
        <Link className="dashboard-brand" href="/student">
          漢字テスト練習室
        </Link>
        <div className="account-bar">
          <span>{profile.display_name || "学習者"}</span>
          <SignOutButton />
        </div>
      </header>
      <section className="dashboard-content test-content">
        <Link className="back-link" href="/student">
          ← 回を選ぶ
        </Link>
        <p className="panel-kicker">REVIEW LIST</p>
        <h1>間違えた問題</h1>
        <p className="dashboard-lead">
          答えを隠して考えてから、答えを見るを押して確認しよう。
        </p>
        {reviewGroups.length ? (
          <div className="wrong-review-groups">
            {reviewGroups.map(({ session, questions }) => (
              <section className="wrong-review-group" key={session.id}>
                <div className="library-heading">
                  <div>
                    <p className="panel-kicker">TEST ROUND</p>
                    <h2>
                      {session.title}
                      {session.print_no
                        ? ` · プリント No.${session.print_no}`
                        : ""}
                    </h2>
                  </div>
                  <span>{questions.length} 問</span>
                </div>
                <ol className="test-question-list">
                  {questions.map(({ question }, index) => (
                    <QuestionReviewCard
                      key={`${session.id}:${question.id}`}
                      number={index + 1}
                      question={question}
                      sessionId={session.id}
                    />
                  ))}
                </ol>
              </section>
            ))}
          </div>
        ) : (
          <p className="empty-questions review-empty">
            まだ間違いの記録はありません。各回の問題にチェックして保存すると、ここで復習できます。
          </p>
        )}
      </section>
    </main>
  );
}
