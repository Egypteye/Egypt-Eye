"use server";

import { redirect } from "next/navigation";
import { fail } from "@/lib/flash";
import { createSupabase } from "@/lib/supabase";

// The two actions that are NOT behind requireStaff(): signing in cannot
// require being signed in. They grant nothing by themselves — what a person
// can then do is decided by the database from their staff role.

export async function signIn(formData: FormData) {
  const email = String(formData.get("email") ?? "").trim().toLowerCase();
  const password = String(formData.get("password") ?? "");
  if (!email || !password) fail("/login", "Enter your email and password.");

  const supabase = await createSupabase();
  const { error } = await supabase.auth.signInWithPassword({ email, password });
  // Deliberately the same message whether the email or the password was
  // wrong, so the form cannot be used to find out who has an account.
  if (error) {
    // A 4xx from the auth service means the details were wrong. Anything else
    // (no connection, service down) is not the person's mistake, and telling
    // them their password is wrong would send them chasing the wrong problem.
    const wrongDetails = typeof error.status === "number" && error.status >= 400 && error.status < 500;
    if (!wrongDetails) {
      console.error("Sign-in service problem:", error.name, error.message);
      fail("/login", "Sign-in is not available right now. Try again in a minute.");
    }
    fail("/login", "That email and password don't match. Check them and try again.");
  }
  redirect("/home");
}

export async function signOut() {
  const supabase = await createSupabase();
  await supabase.auth.signOut();
  redirect("/login");
}
