import { signOut } from "@/app/actions/auth";

export function SignOutButton() {
  return (
    <form action={signOut}>
      <button className="sign-out-button" type="submit">
        ログアウト
      </button>
    </form>
  );
}
