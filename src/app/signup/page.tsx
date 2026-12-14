import { signupAction } from "@/app/auth/actions";
import { AuthForm } from "@/components/auth-form";

export default function SignupPage() {
  return (
    <main className="flex flex-1 items-center justify-center p-6">
      <AuthForm mode="signup" action={signupAction} />
    </main>
  );
}
