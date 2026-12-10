"use client";

import { useFormStatus } from "react-dom";

import { signOutAction } from "@/app/auth/actions";

type SignOutFormProps = {
  className?: string;
  label?: string;
};

export function SignOutForm({ className, label = "Sign out" }: SignOutFormProps) {
  return (
    <form action={signOutAction} className={className}>
      <SignOutButton label={label} />
    </form>
  );
}

function SignOutButton({ label }: { label: string }) {
  const { pending } = useFormStatus();

  return (
    <button className="btn" disabled={pending} type="submit">
      {pending ? "Signing out…" : label}
    </button>
  );
}
