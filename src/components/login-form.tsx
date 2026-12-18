"use client";

import { useActionState } from "react";
import { signIn, type LoginState } from "@/app/actions/auth";

const initialState: LoginState = {};

export function LoginForm() {
  const [state, action, isPending] = useActionState(signIn, initialState);

  return (
    <main className="login-shell">
      <section className="login-intro" aria-label="漢字テスト練習室">
        <div className="intro-topline">
          <span className="brand-mark" aria-hidden="true">
            漢
          </span>
          <span>KANJI STUDY ROOM</span>
        </div>
        <div className="intro-copy">
          <p className="eyebrow">まいにち、少しずつ。</p>
          <h1>
            書けた、読めた。
            <br />
            その一問が力になる。
          </h1>
          <p className="intro-description">
            自分のペースでくり返して、漢字50問テストに備えよう。
          </p>
        </div>
        <div className="kanji-stamp" aria-hidden="true">
          <span>学</span>
          <span>習</span>
          <span>帳</span>
        </div>
        <p className="intro-footer">
          漢字50問テスト練習室 <span>·</span> きょうの一歩から
        </p>
      </section>

      <section className="login-panel">
        <div className="login-panel-inner">
          <p className="panel-kicker">WELCOME BACK</p>
          <h2>ログイン</h2>
          <p className="panel-description">
            登録したメールアドレスでログインしてください。
          </p>

          <form action={action} className="login-form">
            <label htmlFor="email">メールアドレス</label>
            <input
              autoComplete="email"
              id="email"
              name="email"
              placeholder="name@example.com"
              required
              type="email"
            />

            <label htmlFor="password">パスワード</label>
            <input
              autoComplete="current-password"
              id="password"
              name="password"
              placeholder="パスワードを入力"
              required
              type="password"
            />

            {state.error ? (
              <p className="form-error" role="alert">
                {state.error}
              </p>
            ) : null}

            <button className="login-submit" disabled={isPending} type="submit">
              {isPending ? "確認しています…" : "ログインする"}
              <span aria-hidden="true">→</span>
            </button>
          </form>

          <p className="login-note">アカウントの作成は管理者が行います。</p>
        </div>
        <p className="panel-bottom">LEARN AT YOUR OWN PACE</p>
      </section>
    </main>
  );
}
