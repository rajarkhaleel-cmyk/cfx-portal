"use client";

import ThemeSwitcher from "@/components/ThemeSwitcher";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { motion } from "framer-motion";
import { Loader2, Lock, ShieldCheck, User } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { usernameToEmail } from "@/lib/auth";

const fieldClass =
  "w-full rounded-xl border border-slate-200 bg-white py-2.5 pl-10 pr-3 text-sm outline-none transition placeholder:text-slate-400 focus:border-indigo-500 focus:ring-4 focus:ring-indigo-100";

export default function LoginPage() {
  const router = useRouter();
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setLoading(true);
    const supabase = createClient();

    const { error } = await supabase.auth.signInWithPassword({ email: usernameToEmail(username), password });
    if (error) setError(error.message === "Invalid login credentials" ? "Incorrect username or password." : error.message);
    else {
      router.replace("/");
      router.refresh();
    }
    setLoading(false);
  }

  return (
    <main className="relative grid min-h-screen place-items-center overflow-hidden auth-surface p-4">
      <div className="absolute right-4 top-4">
        <ThemeSwitcher onSide />
      </div>

      <motion.form
        onSubmit={onSubmit}
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        transition={{ duration: 0.15 }}
        className="relative w-full max-w-sm space-y-5 rounded-lg bg-white p-7 shadow-lg"
      >
        <div className="text-center">
          <div className="mx-auto grid h-12 w-12 place-items-center rounded-md bg-indigo-600">
            <ShieldCheck className="h-6 w-6 text-white" />
          </div>
          <h1 className="mt-3 text-lg font-semibold text-slate-900">CFX</h1>
          <p className="mt-1 text-sm text-slate-500">
            Sign in with your username and password
          </p>
        </div>

        <div className="relative">
          <User className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            required
            autoComplete="username"
            autoCapitalize="none"
            placeholder="Username"
            value={username}
            onChange={(e) => setUsername(e.target.value)}
            className={fieldClass}
          />
        </div>
        <div className="relative">
          <Lock className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            type="password"
            required
                        autoComplete="current-password"
            placeholder="Password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            className={fieldClass}
          />
        </div>

        {error && <p className="rounded-md bg-rose-50 p-3 text-sm text-rose-700">{error}</p>}

        <button
          disabled={loading}
          aria-busy={loading}
          className="btn btn-primary w-full py-2.5"
        >
          Sign in
        </button>

        <p className="text-center text-xs text-slate-500">
          Accounts are issued by your administrator or inspector. No email or OTP needed.
        </p>
      </motion.form>
    </main>
  );
}
