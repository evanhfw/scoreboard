import type { Metadata } from "next";
import { SignInForm } from "../_components/sign-in-form";

export const metadata: Metadata = {
  title: "Sign In",
  description: "Sign in to sync your matches and favourite teams.",
};

export default function SignInPage() {
  return <SignInForm />;
}
