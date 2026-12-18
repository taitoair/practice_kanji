import { updateLearnerDisplayName } from "@/app/actions/learners";
import { Suspense } from "react";
import Link from "next/link";
import { SignOutButton } from "@/components/sign-out-button";
import {
  createPrintFromRound,
  createTestSession,
} from "@/app/actions/sessions";
import {
  createQuestion,
  importQuestions,
  setQuestionActive,
  updateQuestion,
} from "@/app/actions/questions";
import { requireRole } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/admin";

type QuestionRow = {
  id: string;
  source_id: string | null;
  prompt: string;
  correct_answer: string;
  is_active: boolean;
};

type TestSessionRow = {
  id: string;
  title: string;
  assigned_student: string;
  parent_session_id: string | null;
  print_no: number | null;
  question_ids: string[];
};

type StudentOption = {
  id: string;
  display_name: string;
  email: string;
};

type WrongResultRow = {
  id: string;
  student_id: string;
  session_id: string;
  question_id: string;
  updated_at: string;
};

const notices: Record<string, string> = {
  created: "問題を登録しました。",
  updated: "問題を更新しました。",
  archived: "問題を出題停止にしました。過去の記録は保持されています。",
  restored: "問題を出題対象に戻しました。",
  imported: "CSVの問題を登録しました。",
  invalid: "必須項目と文字数を確認してください。",
  "csv-file-error": "CSVファイルを選択してください（2MB以下）。",
  "csv-format-error":
    "CSVの形式を確認してください。列は prompt, correct_answer です。",
  "csv-row-error":
    "CSVに空欄または文字数超過の行があります。全行を確認してから再登録してください。",
  "save-error":
    "保存できませんでした。入力内容とSupabase設定を確認してください。",
  "round-created": "テスト回を作成して生徒に割り当てました。",
  "print-created": "新しいプリントを作成しました。",
  "print-not-enough": "プリント作成には、回に有効な問題が50問必要です。",
  "print-save-error":
    "プリントを作成できませんでした。もう一度お試しください。",
  "round-invalid":
    "回のタイトル、生徒を確認し、出題問題を50問ちょうど選んでください。",
  "round-student-error": "割り当て先の生徒を確認できませんでした。",
  "round-save-error":
    "テスト回を保存できませんでした。Supabase設定を確認してください。",
  "round-error": "登録先の回を選び直してください。",
  "duplicate-id": "この回に同じCSV IDがすでにあります。IDを確認してください。",
  "learner-name-updated": "学習者名を更新しました。",
  "learner-name-invalid": "学習者名は1〜80文字で入力してください。",
  "learner-name-error": "学習者名を更新できませんでした。",
};

type AdminPageProps = {
  searchParams: Promise<{
    notice?: string | string[];
    round?: string | string[];
  }>;
};

export default function AdminPage({ searchParams }: AdminPageProps) {
  return (
    <Suspense
      fallback={
        <main className="auth-loading">管理者ページを確認しています…</main>
      }
    >
      <AdminContent searchParams={searchParams} />
    </Suspense>
  );
}

async function AdminContent({ searchParams }: AdminPageProps) {
  const [profile, params] = await Promise.all([
    requireRole("admin"),
    searchParams,
  ]);
  const noticeKey = Array.isArray(params.notice)
    ? params.notice[0]
    : params.notice;
  const notice = noticeKey ? notices[noticeKey] : undefined;
  const requestedRoundId = Array.isArray(params.round)
    ? params.round[0]
    : params.round;
  const hasSecretKey = Boolean(process.env.SUPABASE_SECRET_KEY);
  let allQuestions: QuestionRow[] = [];
  let sessions: TestSessionRow[] = [];
  let students: StudentOption[] = [];
  let wrongResults: WrongResultRow[] = [];
  let loadError = false;
  let sourceIdReady = true;
  let printSchemaReady = true;

  if (hasSecretKey) {
    const supabase = createAdminClient();
    const [
      initialQuestionResult,
      initialSessionResult,
      studentResult,
      wrongResult,
    ] = await Promise.all([
      supabase
        .from("questions")
        .select("id, source_id, prompt, correct_answer, is_active")
        .order("is_active", { ascending: false })
        .order("created_at", { ascending: true }),
      supabase
        .from("test_sessions")
        .select(
          "id, title, assigned_student, parent_session_id, print_no, question_ids",
        )
        .order("created_at", { ascending: false }),
      supabase
        .from("profiles")
        .select("id, display_name")
        .eq("role", "student")
        .order("display_name"),
      supabase
        .from("test_results")
        .select("id, student_id, session_id, question_id, updated_at")
        .eq("marked_wrong", true)
        .order("updated_at", { ascending: false })
        .limit(1000),
    ]);
    wrongResults = (wrongResult.data ?? []) as WrongResultRow[];
    const { data: authUsers, error: authUsersError } =
      await supabase.auth.admin.listUsers({ page: 1, perPage: 1000 });
    const emailsByUserId = new Map(
      (authUsers?.users ?? []).map((user) => [user.id, user.email ?? ""]),
    );
    let sessionRows = initialSessionResult.data;
    if (initialSessionResult.error) {
      printSchemaReady = false;
      const legacySessionResult = await supabase
        .from("test_sessions")
        .select("id, title, assigned_student, question_ids")
        .order("created_at", { ascending: false });
      sessionRows = (legacySessionResult.data ?? []).map((session) => ({
        ...session,
        parent_session_id: null,
        print_no: null,
      }));
      loadError = Boolean(
        legacySessionResult.error || studentResult.error || authUsersError,
      );
    }
    if (initialQuestionResult.error) {
      sourceIdReady = false;
      const legacyQuestionResult = await supabase
        .from("questions")
        .select("id, prompt, correct_answer, is_active")
        .order("is_active", { ascending: false })
        .order("created_at", { ascending: true });
      allQuestions = (legacyQuestionResult.data ?? []).map((question) => ({
        ...question,
        source_id: null,
      })) as QuestionRow[];
      loadError = Boolean(
        (initialSessionResult.error && printSchemaReady) ||
        studentResult.error ||
        authUsersError ||
        legacyQuestionResult.error,
      );
    } else {
      allQuestions = (initialQuestionResult.data ?? []) as QuestionRow[];
      loadError = Boolean(
        (initialSessionResult.error && printSchemaReady) ||
        studentResult.error ||
        authUsersError,
      );
    }

    sessions = (sessionRows ?? []) as TestSessionRow[];
    students = (
      (studentResult.data ?? []) as Omit<StudentOption, "email">[]
    ).map((student) => ({
      ...student,
      email: emailsByUserId.get(student.id) ?? "",
    }));
  }

  const rounds = sessions.filter(
    (session) => session.parent_session_id === null,
  );
  const selectedRound = rounds.find(
    (session) => session.id === requestedRoundId,
  );
  const roundPrints = selectedRound
    ? sessions
        .filter((session) => session.parent_session_id === selectedRound.id)
        .sort((left, right) => (left.print_no ?? 0) - (right.print_no ?? 0))
    : [];
  const allQuestionsById = new Map(
    allQuestions.map((question) => [question.id, question]),
  );
  const questions = selectedRound
    ? selectedRound.question_ids.flatMap((id) => {
        const question = allQuestionsById.get(id);
        return question ? [question] : [];
      })
    : [];
  const activeQuestionCount = questions.filter(
    (question) => question.is_active,
  ).length;
  const sessionsById = new Map(
    sessions.map((session) => [session.id, session]),
  );
  const studentsById = new Map(
    students.map((student) => [student.id, student]),
  );
  const questionRowsById = new Map(
    allQuestions.map((question) => [question.id, question]),
  );
  const reviewRows = wrongResults.flatMap((result) => {
    const session = sessionsById.get(result.session_id);
    const student = studentsById.get(result.student_id);
    const question = questionRowsById.get(result.question_id);
    if (!session || !student || !question) return [];
    const round = session.parent_session_id
      ? sessionsById.get(session.parent_session_id)
      : session;
    return [{ result, session, round, student, question }];
  });
  return (
    <main className="dashboard-shell">
      <header className="dashboard-header">
        <Link className="dashboard-brand" href="/">
          漢字テスト練習室
        </Link>
        <div className="account-bar">
          <span>{profile.display_name || "管理者"}</span>
          <SignOutButton />
        </div>
      </header>
      <section className="dashboard-content admin-content">
        <div className="admin-heading-row">
          <div>
            <p className="panel-kicker">QUESTION LIBRARY</p>
            <h1>問題管理</h1>
            <p className="dashboard-lead">問題文と正解を登録します。</p>
          </div>
          <p className="question-count">
            <strong>{questions.length}</strong> 問 登録済み
          </p>
        </div>

        {notice ? (
          <p className="admin-notice" role="status">
            {notice}
          </p>
        ) : null}
        {!hasSecretKey ? (
          <p className="admin-notice admin-notice-error" role="alert">
            `.env.local` に SUPABASE_SECRET_KEY
            を設定して、開発サーバーを再起動してください。
          </p>
        ) : null}
        {loadError ? (
          <p className="admin-notice admin-notice-error" role="alert">
            問題を読み込めませんでした。Supabase の接続設定を確認してください。
          </p>
        ) : null}
        {!sourceIdReady ? (
          <div className="admin-notice admin-notice-error" role="alert">
            <p>
              CSV IDを保存する列がまだありません。Supabase SQL
              Editorで次のSQLを1回実行してください。
            </p>
            <pre>
              alter table public.questions add column if not exists source_id
              text;
            </pre>
          </div>
        ) : null}
        {!printSchemaReady ? (
          <div className="admin-notice admin-notice-error" role="alert">
            <p>
              プリント別に回答を保存するDB更新が未適用です。Supabase SQL
              Editorで
              <code>supabase/migrations/20261219000002_test_prints.sql</code>
              を実行してください。
            </p>
          </div>
        ) : null}

        {hasSecretKey ? (
          <>
            <section className="learner-directory">
              <div className="library-heading">
                <div>
                  <p className="panel-kicker">LEARNERS</p>
                  <h2>学習者</h2>
                </div>
                <span>{students.length} 人</span>
              </div>
              {students.length ? (
                <div className="learner-list">
                  {students.map((student) => (
                    <form
                      action={updateLearnerDisplayName}
                      className="learner-row"
                      key={student.id}
                    >
                      <input
                        name="learner_id"
                        type="hidden"
                        value={student.id}
                      />
                      {selectedRound ? (
                        <input
                          name="round_id"
                          type="hidden"
                          value={selectedRound.id}
                        />
                      ) : null}
                      <div className="learner-identity">
                        <strong>{student.display_name || "名前未設定"}</strong>
                        <span>{student.email || "メール未登録"}</span>
                      </div>
                      <label className="admin-field">
                        <span>表示名</span>
                        <input
                          defaultValue={student.display_name}
                          maxLength={80}
                          name="display_name"
                          placeholder="例: 妹の名前"
                          required
                        />
                      </label>
                      <button className="admin-secondary-button" type="submit">
                        名前を保存
                      </button>
                    </form>
                  ))}
                </div>
              ) : (
                <p className="empty-questions">
                  学習者アカウントがありません。
                </p>
              )}
            </section>

            <section className="round-management">
              <div className="library-heading">
                <div>
                  <p className="panel-kicker">TEST ROUNDS</p>
                  <h2>1. 回を作成して選択</h2>
                </div>
                <span>{sessions.length} 回</span>
              </div>
              <form action={createTestSession} className="round-create-form">
                <label className="admin-field">
                  <span>回の名前</span>
                  <input
                    maxLength={80}
                    name="title"
                    placeholder="例: 第1回 12月テスト"
                    required
                  />
                </label>
                <label className="admin-field">
                  <span>割り当てる生徒</span>
                  <select defaultValue="" name="assigned_student" required>
                    <option disabled value="">
                      生徒を選択
                    </option>
                    {students.map((student) => (
                      <option key={student.id} value={student.id}>
                        {student.display_name || "名前未設定"}
                        {student.email ? ` · ${student.email}` : ""}
                      </option>
                    ))}
                  </select>
                </label>
                <button className="admin-primary-button" type="submit">
                  回を作成 <span aria-hidden="true">＋</span>
                </button>
              </form>

              <form action="/admin" className="round-select-form" method="get">
                <label className="admin-field">
                  <span>問題を登録する回</span>
                  <select
                    defaultValue={selectedRound?.id ?? ""}
                    name="round"
                    required
                  >
                    <option disabled value="">
                      回を選択
                    </option>
                    {rounds.map((session) => (
                      <option key={session.id} value={session.id}>
                        {session.title} ({session.question_ids.length}問)
                      </option>
                    ))}
                  </select>
                </label>
                <button className="admin-secondary-button" type="submit">
                  この回を選択
                </button>
              </form>
            </section>

            {selectedRound && sourceIdReady ? (
              <>
                <div className="selected-round-banner">
                  <span>選択中</span>
                  <strong>{selectedRound.title}</strong>
                  <span>{questions.length} 問</span>
                </div>
                <section className="round-print-management">
                  <div className="library-heading">
                    <div>
                      <p className="panel-kicker">PRINTS</p>
                      <h2>プリント作成・一覧</h2>
                    </div>
                    <span>{roundPrints.length} 枚</span>
                  </div>
                  {printSchemaReady ? (
                    <form action={createPrintFromRound}>
                      <input
                        name="round_id"
                        type="hidden"
                        value={selectedRound.id}
                      />
                      <button className="admin-primary-button" type="submit">
                        ランダム50問でプリントを作成
                        <span aria-hidden="true">＋</span>
                      </button>
                    </form>
                  ) : null}
                  {roundPrints.length ? (
                    <ul className="round-list admin-round-list">
                      {roundPrints.map((print) => (
                        <li className="round-list-item" key={print.id}>
                          <div>
                            <strong>プリント No.{print.print_no}</strong>
                            <span>
                              {print.question_ids.length} 問・回答記録は独立
                            </span>
                          </div>
                          <span className="round-question-count">
                            No.{print.print_no}
                          </span>
                          <Link
                            className="round-open-link"
                            href={`/tests/${print.id}/print`}
                          >
                            印刷する <span aria-hidden="true">↗</span>
                          </Link>
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <p className="empty-questions">
                      まだプリントがありません。
                    </p>
                  )}
                </section>
                <div className="admin-tools">
                  <section className="admin-tool-section">
                    <div className="section-heading">
                      <span className="section-index">02</span>
                      <div>
                        <h2>この回に問題を追加</h2>
                        <p>CSV IDは省略すると自動で連番になります。</p>
                      </div>
                    </div>
                    <form
                      action={createQuestion}
                      className="question-create-form"
                    >
                      <input
                        name="round_id"
                        type="hidden"
                        value={selectedRound.id}
                      />
                      <label className="admin-field admin-field-wide">
                        <span>問題</span>
                        <textarea
                          maxLength={1000}
                          name="prompt"
                          required
                          rows={2}
                        />
                      </label>
                      <label className="admin-field">
                        <span>正解</span>
                        <input maxLength={500} name="correct_answer" required />
                      </label>
                      <label className="admin-field">
                        <span>CSV ID（任意）</span>
                        <input maxLength={100} name="source_id" />
                      </label>
                      <button className="admin-primary-button" type="submit">
                        この回に追加 <span aria-hidden="true">＋</span>
                      </button>
                    </form>
                  </section>

                  <section className="admin-tool-section csv-section">
                    <div className="section-heading">
                      <span className="section-index">03</span>
                      <div>
                        <h2>CSVからこの回に一括登録</h2>
                        <p>必須列: id, prompt, correct_answer</p>
                      </div>
                    </div>
                    <form action={importQuestions} className="csv-import-form">
                      <input
                        name="round_id"
                        type="hidden"
                        value={selectedRound.id}
                      />
                      <label className="admin-field">
                        <span>CSVファイル</span>
                        <input
                          accept=".csv,text/csv"
                          name="csv_file"
                          required
                          type="file"
                        />
                      </label>
                      <p className="csv-hint">
                        CSVのidを一覧のオレンジ番号として表示します。番号はそのまま保持されます。
                      </p>
                      <button className="admin-secondary-button" type="submit">
                        この回に読み込む
                      </button>
                    </form>
                  </section>
                </div>

                <section className="question-library">
                  <div className="library-heading">
                    <div>
                      <p className="panel-kicker">QUESTIONS IN ROUND</p>
                      <h2>{selectedRound.title} の問題</h2>
                    </div>
                    <span>{activeQuestionCount} 問 出題対象</span>
                  </div>
                  {questions.length === 0 ? (
                    <p className="empty-questions">
                      この回にはまだ問題がありません。CSV
                      ID付きのCSVを読み込んでください。
                    </p>
                  ) : (
                    <div className="question-list">
                      {questions.map((question, index) => (
                        <article
                          className={`question-row${question.is_active ? "" : " question-row-inactive"}`}
                          key={question.id}
                        >
                          <div className="question-row-topline">
                            <span className="question-number">
                              {question.source_id || String(index + 1)}
                            </span>
                            <span
                              className={`question-status${question.is_active ? "" : " is-inactive"}`}
                            >
                              {question.is_active ? "出題対象" : "停止中"}
                            </span>
                          </div>
                          <form
                            action={updateQuestion}
                            className="question-edit-form"
                          >
                            <input
                              name="round_id"
                              type="hidden"
                              value={selectedRound.id}
                            />
                            <input
                              name="id"
                              type="hidden"
                              value={question.id}
                            />
                            <label className="admin-field">
                              <span>CSV ID</span>
                              <input
                                defaultValue={question.source_id ?? ""}
                                maxLength={100}
                                name="source_id"
                                required
                              />
                            </label>
                            <label className="admin-field admin-field-wide">
                              <span>問題</span>
                              <textarea
                                defaultValue={question.prompt}
                                maxLength={1000}
                                name="prompt"
                                required
                                rows={2}
                              />
                            </label>
                            <label className="admin-field">
                              <span>正解</span>
                              <input
                                defaultValue={question.correct_answer}
                                maxLength={500}
                                name="correct_answer"
                                required
                              />
                            </label>
                            <button className="admin-save-button" type="submit">
                              変更を保存
                            </button>
                          </form>
                          <form
                            action={setQuestionActive}
                            className="question-status-form"
                          >
                            <input
                              name="round_id"
                              type="hidden"
                              value={selectedRound.id}
                            />
                            <input
                              name="id"
                              type="hidden"
                              value={question.id}
                            />
                            <input
                              name="is_active"
                              type="hidden"
                              value={String(!question.is_active)}
                            />
                            <button className="text-action" type="submit">
                              {question.is_active ? "出題を停止" : "出題を再開"}
                            </button>
                          </form>
                        </article>
                      ))}
                    </div>
                  )}
                </section>
              </>
            ) : (
              <p className="empty-questions">
                先に回を作成するか、登録先の回を選択してください。
              </p>
            )}

            <section className="round-list-section">
              <h3>作成済みの回</h3>
              {sessions.length ? (
                <ul className="round-list admin-round-list">
                  {rounds.map((session) => {
                    const student = students.find(
                      (option) => option.id === session.assigned_student,
                    );
                    return (
                      <li className="round-list-item" key={session.id}>
                        <div>
                          <strong>{session.title}</strong>
                          <span>{student?.display_name || "名前未設定"}</span>
                          {student?.email ? (
                            <span className="learner-email">
                              {student.email}
                            </span>
                          ) : null}
                        </div>
                        <span className="round-question-count">
                          {session.question_ids.length} 問
                        </span>
                        <Link
                          className="round-open-link"
                          href={`/admin?round=${session.id}`}
                        >
                          選択して登録 →
                        </Link>
                      </li>
                    );
                  })}
                </ul>
              ) : (
                <p className="empty-questions">まだ回が作成されていません。</p>
              )}
            </section>

            <section className="wrong-results-section">
              <div className="library-heading">
                <div>
                  <p className="panel-kicker">MISTAKE REVIEW</p>
                  <h2>学習者の間違い</h2>
                </div>
                <span>{reviewRows.length} 件</span>
              </div>
              {reviewRows.length ? (
                <ul className="wrong-results-list">
                  {reviewRows.map(
                    ({ result, session, round, student, question }) => (
                      <li className="wrong-result-row" key={result.id}>
                        <span className="question-number">
                          {question.source_id || "No."}
                        </span>
                        <div className="wrong-result-main">
                          <strong>{question.prompt}</strong>
                          <span>
                            {student.display_name || "名前未設定"}
                            {student.email ? ` · ${student.email}` : ""}
                          </span>
                        </div>
                        <div className="wrong-result-context">
                          <span>{round?.title ?? session.title}</span>
                          {session.print_no ? (
                            <span>プリント No.{session.print_no}</span>
                          ) : null}
                        </div>
                      </li>
                    ),
                  )}
                </ul>
              ) : (
                <p className="empty-questions">
                  まだ間違いの記録はありません。
                </p>
              )}
            </section>
          </>
        ) : null}
      </section>
    </main>
  );
}
