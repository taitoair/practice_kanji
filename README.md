# 漢字50問テスト対策

Next.js App Router、TypeScript、Tailwind CSS、Supabase Auth / Database を使う漢字テスト対策アプリです。メール・パスワード認証とadmin/studentの画面分岐、管理者向け問題管理を実装しています。

## 必要環境

- Node.js 20.9 以上
- npm
- Supabase プロジェクト

## セットアップ

空のプロジェクトフォルダーから始める場合:

```bash
npx create-next-app@latest . --ts --tailwind --eslint --app --src-dir --use-npm --import-alias "@/*"
```

依存パッケージは次のコマンドで導入できます（この作業ツリーでは実行済みです）。

```bash
npm install
```

環境変数ファイルを作り、Supabase の Project URL と Publishable key を設定します。

```bash
cp .env.example .env.local
```

`SUPABASE_SECRET_KEY` はadmin確認後のサーバー処理だけで使い、`NEXT_PUBLIC_` を付けたりブラウザーへ渡したりしないでください。通常の認証にはPublishable keyを使います。

## DB

`supabase/migrations/20261219000000_initial_schema.sql` を Supabase SQL Editor で実行します。Supabase CLI を使う場合は `npx supabase init`、`npx supabase link --project-ref <project-ref>`、`npx supabase db push` の順に実行します。

すでに初期スキーマを適用済みの場合は、CSV ID保存列のmigration `supabase/migrations/20261219000001_question_source_id.sql` を実行します。

さらに、回と複数プリントを分けるmigration `supabase/migrations/20261219000002_test_prints.sql` を既存プロジェクトのSQL Editorで実行します。

Auth で作成したユーザーは自動的に `student` として `profiles` に登録されます。最初の管理者は Supabase SQL Editor から対象ユーザーの role を変更してください。

```sql
update public.profiles
set role = 'admin'
where id = (select id from auth.users where email = 'admin@example.com');
```

RLS により、生徒は自分に割り当てられたテストと結果だけを扱えます。`correct_answer` は authenticated ロールへ列権限を付与していません。管理者向け問題操作はServer Actionごとにadmin権限を確認し、サーバー専用Secret keyで行います。問題の削除は過去の成績を残すため、物理削除ではなく出題停止として扱います。

## 問題管理

`/admin` で回を作成し、回を選択してからその回専用の問題を登録します。CSV一括登録の列は `id`, `prompt`, `correct_answer`（日本語なら「番号」「問題」「正解」）です。CSVのIDは管理画面のオレンジ番号として表示されます。CSVはUTF-8、最大2MBです。

```csv
id,prompt,correct_answer
001,毎日の＿＿を大切にする。,生活
```

管理者が回を選んで「ランダム50問でプリントを作成」するたび、プリントNoが増え、問題順も新しくなります。生徒は `/student` で回を選び、さらにプリントNoを選んで問題を解きます。回答・間違い記録はプリントごとに独立します。問題プリントは2枚、各ページ2列（左13問、右12問）で、解答用紙の順番も一致します。問題間の罫線はなく、各問の解答欄だけ線を印刷します。ホームの「間違いを復習」では、間違いを回・プリントNoごとに見直せます。

管理者は管理画面のプリント一覧から各プリントを印刷できます。学習者欄で表示名を設定でき、メールアドレスも併記されます。管理画面下部の「学習者の間違い」では、学習者・回・プリントNo・CSV ID・問題文を確認できます。

## 開発サーバー

```bash
npm run dev
```

ブラウザーで `http://localhost:3000` を開きます。品質確認は `npm run lint` と `npm run build` です。

## ディレクトリ構成

```text
src/
	app/
		admin/                 管理者画面
		student/               生徒画面
		tests/[sessionId]/     割り当てテスト
	components/              共通UI
	lib/supabase/            server.ts / browser.ts クライアント
supabase/
	migrations/              SQLスキーマ
```

主要パッケージ: `next`, `react`, `typescript`, `tailwindcss`, `@supabase/supabase-js`, `@supabase/ssr`, `papaparse`, `server-only`。
