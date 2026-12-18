import { Suspense } from "react";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { SignOutButton } from "@/components/sign-out-button";
import { requireRole } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";

type TestPageProps = {
  params: Promise<{ sessionId: string }>;
};

type SessionRow = {
  id: string;
  title: string;
  parent_session_id: string | null;
  print_no: number | null;
  question_ids: string[];
};

export default function TestSessionPage({ params }: TestPageProps) {
  return (
    <Suspense
      fallback={<main className="auth-loading">テストを読み込んでいます…</main>}
    >
      <TestSessionContent params={params} />
    </Suspense>
  );
}

async function TestSessionContent({ params }: TestPageProps) {
  const [{ sessionId }, profile] = await Promise.all([
    params,
    requireRole("student"),
  ]);
  const supabase = await createClient();
  const { data: selectedSession } = await supabase
    .from("test_sessions")
    .select("id, title, parent_session_id, print_no, question_ids")
    .eq("id", sessionId)
    .eq("assigned_student", profile.id)
    .maybeSingle();

  if (!selectedSession) notFound();

  if (selectedSession.parent_session_id !== null) {
    redirect(`/tests/${selectedSession.id}/print`);
  }

  const session = selectedSession as SessionRow;
  const { data: printRows } = await supabase
    .from("test_sessions")
    .select("id, title, parent_session_id, print_no, question_ids")
    .eq("parent_session_id", session.id)
    .eq("assigned_student", profile.id)
    .order("print_no");
  const prints = (printRows ?? []) as SessionRow[];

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
          ← 回を選び直す
        </Link>
        <p className="panel-kicker">PRACTICE ROUND</p>
        <h1>{session.title}</h1>
        <p className="dashboard-lead">解くプリントを選んでください。</p>
        {prints.length ? (
          <ul className="round-list print-selection-list">
            {prints.map((print) => (
              <li className="round-list-item" key={print.id}>
                <div className="round-list-title">
                  <span className="question-number">No.{print.print_no}</span>
                  <div>
                    <strong>
                      {print.title} · プリント No.{print.print_no}
                    </strong>
                    <span>{print.question_ids.length} 問</span>
                  </div>
                </div>
                <div className="test-print-links">
                  <Link
                    className="admin-secondary-button"
                    href={`/tests/${print.id}/print`}
                  >
                    問題プリント
                  </Link>
                  <Link
                    className="admin-primary-button"
                    href={`/tests/${print.id}/answers`}
                  >
                    解答ページ <span aria-hidden="true">→</span>
                  </Link>
                </div>
              </li>
            ))}
          </ul>
        ) : (
          <p className="empty-questions">
            この回にはまだプリントがありません。
          </p>
        )}
      </section>
    </main>
  );
}
