import type { Metadata } from "next";
import { SignInForm } from "../_components/sign-in-form";

export const metadata: Metadata = {
  title: "Sign In",
  description: "Sign in to sync your matches and favourite teams.",
};

export default async function SignInPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const params = await searchParams;
  return (
    <SignInForm
      notice={
        params.useEmail
          ? "Please verify your email with a code."
          : params.oauthError
            ? "Google sign-in is unavailable. Try email instead."
            : ""
      }
    />
  );
}
