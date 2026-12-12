import type { Metadata } from "next";
import { SignUpForm } from "../_components/sign-up-form";

export const metadata: Metadata = {
  title: "Sign Up",
  description: "Buat akun PitchPulse gratis dan pilih tim favorit untuk matchday yang personal.",
};

export default function SignUpPage() {
  return <SignUpForm />;
}
