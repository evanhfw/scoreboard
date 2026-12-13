import type { Metadata } from "next";
import { SignUpForm } from "../_components/sign-up-form";

export const metadata: Metadata = {
  title: "Sign Up",
  description: "Create your free account and choose your favourite teams.",
};

export default function SignUpPage() {
  return <SignUpForm />;
}
