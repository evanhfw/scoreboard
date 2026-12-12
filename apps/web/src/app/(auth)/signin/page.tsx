import type { Metadata } from "next";
import { SignInForm } from "../_components/sign-in-form";

export const metadata: Metadata = {
  title: "Sign In",
  description: "Masuk ke PitchPulse untuk sinkronisasi pinned match, tim favorit, dan AI Daily Brief.",
};

export default function SignInPage() {
  return <SignInForm />;
}
