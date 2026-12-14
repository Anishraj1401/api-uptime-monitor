import { Suspense } from "react";
import { loginAction } from "@/app/auth/actions";
import { AuthForm } from "@/components/auth-form";

interface LoginPageProps {
  searchParams: Promise<{ next?: string; error?: string }>;
}

async function LoginFormContainer({ searchParams }: LoginPageProps) {
  const params = await searchParams;
  return (
    <AuthForm
      mode="login"
      action={loginAction}
      nextPath={params.next}
      initialError={params.error}
    />
  );
}

export default function LoginPage({ searchParams }: LoginPageProps) {
  return (
    <main className="flex flex-1 items-center justify-center p-6">
      <Suspense
        fallback={
          <div className="w-full max-w-md rounded-2xl border border-zinc-200 bg-white p-8 text-sm text-zinc-500 dark:border-zinc-800 dark:bg-zinc-900">
            Loading login form...
          </div>
        }
      >
        <LoginFormContainer searchParams={searchParams} />
      </Suspense>
    </main>
  );
}
