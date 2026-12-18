import { Suspense } from "react";
import Link from "next/link";
import { SignOutButton } from "@/components/sign-out-button";
import { requireRole } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";

type AssignedSession = {
  id: string;
  title: string;
  parent_session_id: string | null;
  print_no: number | null;
  question_ids: string[];
  created_at: string;
};

export default function StudentPage() {
  return (
    <Suspense
      fallback={
        <main className="auth-loading">学習ページを確認しています…</main>
      }
    >
      <StudentContent />
    </Suspense>
  );
}

async function StudentContent() {
  const profile = await requireRole("student");
  const supabase = await createClient();
  const [sessionResult, { count: wrongCount }] = await Promise.all([
    supabase
      .from("test_sessions")
      .select(
        "id, title, parent_session_id, print_no, question_ids, created_at",
      )
      .order("created_at", { ascending: false }),
    supabase
      .from("test_results")
      .select("id", { count: "exact", head: true })
      .eq("student_id", profile.id)
      .eq("marked_wrong", true),
  ]);
  const printSchemaReady = !sessionResult.error;
  const legacySessionResult = sessionResult.error
    ? await supabase
        .from("test_sessions")
        .select("id, title, question_ids, created_at")
        .order("created_at", { ascending: false })
    : null;
  const sessionRows = sessionResult.error
    ? (legacySessionResult?.data ?? []).map((session) => ({
        ...session,
        parent_session_id: null,
        print_no: null,
      }))
    : (sessionResult.data ?? []);
  const sessions = (sessionRows as AssignedSession[]).filter(
    (session) => session.parent_session_id === null,
  );

  return (
    <main className="dashboard-shell">
      <header className="dashboard-header">
        <Link className="dashboard-brand" href="/">
          漢字テスト練習室
        </Link>
        <div className="account-bar">
          <span>{profile.display_name || "学習者"}</span>
          <SignOutButton />
        </div>
      </header>
      <section className="dashboard-content">
        <p className="panel-kicker">YOUR STUDY DESK</p>
        <h1>
          {profile.display_name
            ? `${profile.display_name}さん、こんにちは。`
            : "こんにちは。"}
        </h1>
        <p className="dashboard-lead">今日の漢字も、一問ずつ取り組もう。</p>
        <Link className="review-link" href="/student/review">
          間違いを復習 <span>{wrongCount ?? 0} 問</span>{" "}
          <span aria-hidden="true">→</span>
        </Link>
        {!printSchemaReady ? (
          <p className="admin-notice admin-notice-error" role="status">
            プリント選択を使うには、管理者がSupabaseのDB更新を行う必要があります。現在は回だけ表示しています。
          </p>
        ) : null}
        <div className="student-round-section">
          <div className="library-heading">
            <div>
              <p className="panel-kicker">ASSIGNED ROUNDS</p>
              <h2>テストの回を選ぶ</h2>
            </div>
            <span>{sessions.length} 回</span>
          </div>
          {sessions.length ? (
            <ul className="round-list">
              {sessions.map((session, index) => (
                <li className="round-list-item" key={session.id}>
                  <div className="round-list-title">
                    <span className="question-number">
                      {String(index + 1).padStart(2, "0")}
                    </span>
                    <div>
                      <strong>{session.title}</strong>
                      <span>{session.question_ids.length} 問</span>
                    </div>
                  </div>
                  <Link
                    className="round-open-link"
                    href={`/tests/${session.id}`}
                  >
                    この回を開く <span aria-hidden="true">→</span>
                  </Link>
                </li>
              ))}
            </ul>
          ) : (
            <p className="empty-questions">
              まだテストが割り当てられていません。
            </p>
          )}
        </div>
      </section>
    </main>
  );
}
