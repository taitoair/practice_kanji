"use server";

import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";

export type LoginState = {
  error?: string;
};

export async function signIn(
  _previousState: LoginState,
  formData: FormData,
): Promise<LoginState> {
  const email = String(formData.get("email") ?? "").trim();
  const password = String(formData.get("password") ?? "");

  if (!email || !password) {
    return { error: "メールアドレスとパスワードを入力してください。" };
  }

  const supabase = await createClient();
  const { error: signInError } = await supabase.auth.signInWithPassword({
    email,
    password,
  });

  if (signInError) {
    if (signInError.code === "email_not_confirmed") {
      return {
        error:
          "メールアドレスが未確認です。Supabase の Authentication → Users で対象ユーザーを確認済みにしてください。",
      };
    }

    if (signInError.code === "invalid_credentials") {
      return {
        error:
          "メールアドレスかパスワードが違います。Authentication → Users の登録メールと、ユーザー作成時のパスワードを確認してください。",
      };
    }

    if (signInError.code === "over_request_rate_limit") {
      return {
        error:
          "ログイン試行が多すぎます。少し待ってからもう一度お試しください。",
      };
    }

    return {
      error: `ログイン処理に失敗しました。Supabase の Authentication → Logs を確認してください。${signInError.code ? ` (${signInError.code})` : ""}`,
    };
  }

  const { data: claimsData, error: claimsError } =
    await supabase.auth.getClaims();
  const userId = claimsData?.claims?.sub;

  if (claimsError || typeof userId !== "string") {
    await supabase.auth.signOut();
    return { error: "ユーザー情報を確認できませんでした。" };
  }

  const { data: profile } = await supabase
    .from("profiles")
    .select("role")
    .eq("id", userId)
    .maybeSingle();

  if (!profile || (profile.role !== "admin" && profile.role !== "student")) {
    await supabase.auth.signOut();
    return {
      error: "利用できるプロフィールがありません。管理者に確認してください。",
    };
  }

  redirect(`/${profile.role}`);
}

export async function signOut() {
  const supabase = await createClient();
  await supabase.auth.signOut();
  redirect("/");
}
