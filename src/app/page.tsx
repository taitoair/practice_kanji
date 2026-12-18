import { Suspense } from "react";
import { redirect } from "next/navigation";
import { LoginForm } from "@/components/login-form";
import { getCurrentProfile } from "@/lib/auth";

export default function Home() {
  return (
    <Suspense
      fallback={
        <main className="auth-loading">ログイン状態を確認しています…</main>
      }
    >
      <HomeContent />
    </Suspense>
  );
}

async function HomeContent() {
  const profile = await getCurrentProfile();

  if (profile?.role === "admin" || profile?.role === "student") {
    redirect(`/${profile.role}`);
  }

  return <LoginForm />;
}
