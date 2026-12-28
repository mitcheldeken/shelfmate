import { useState } from "react";
import { useSignInWithUsernamePassword, useSignUpWithUsernamePassword } from "@convex-dev/auth/methods/username-password/react";
import { api } from "../../convex/_generated/api";

const MESSAGES: Record<string, string> = {
  INVALID_PASSWORD: "That password doesn't match.",
  USER_NOT_FOUND: "No account with that name. First time here? Create the owner account below.",
  USERNAME_TAKEN: "That name is taken.",
  PASSWORD_TOO_SHORT: "Use at least 8 characters.",
  RATE_LIMITED: "Too many attempts. Wait a minute and try again.",
};

export function Login() {
  const [mode, setMode] = useState<"in" | "up">("in");
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const signIn = useSignInWithUsernamePassword(api.auth);
  const signUp = useSignUpWithUsernamePassword(api.auth);
  const pending = signIn.pending || signUp.pending;

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    try {
      const res = mode === "in" ? await signIn.signIn({ username, password }) : await signUp.signUp({ username, password });
      if (res.status !== "complete") {
        const code = (res as { userError?: { error?: string } }).userError?.error ?? "UNKNOWN";
        setError(MESSAGES[code] ?? `Couldn't sign in (${code.toLowerCase().replace(/_/g, " ")}).`);
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      setError(msg.includes("already has an owner") ? "This shelf already has an owner. Sign in instead." : "Something went wrong. Try again.");
    }
  };

  return (
    <main className="grid min-h-dvh place-items-center px-4 py-[max(16px,env(safe-area-inset-top))]">
      <form onSubmit={submit} className="w-full max-w-[360px] rounded-[24px] bg-surface p-7 shadow-pop ring-1 ring-line">
        <h1 className="text-[22px] font-semibold tracking-[-0.02em]">{mode === "in" ? "Open your shelf" : "Create the owner account"}</h1>
        <p className="mt-1.5 text-[13.5px] text-muted">
          {mode === "in" ? "This shelf is private." : "Only one account can ever be created on this shelf."}
        </p>
        <label className="mt-6 block text-[13px] font-medium text-ink-2">
          Name
          <input
            value={username}
            onChange={(e) => setUsername(e.target.value)}
            autoComplete="username"
            required
            className="mt-1.5 block h-11 w-full rounded-xl bg-surface-2 px-3.5 text-[16px] ring-1 ring-line outline-none focus:ring-ink"
          />
        </label>
        <label className="mt-4 block text-[13px] font-medium text-ink-2">
          Password
          <input
            type="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            autoComplete={mode === "in" ? "current-password" : "new-password"}
            required
            minLength={8}
            className="mt-1.5 block h-11 w-full rounded-xl bg-surface-2 px-3.5 text-[16px] ring-1 ring-line outline-none focus:ring-ink"
          />
        </label>
        {error && <p className="mt-4 rounded-xl bg-con-bg px-3 py-2 text-[13px] text-con">{error}</p>}
        <button disabled={pending} className="mt-6 h-11 w-full rounded-full bg-ink text-[15px] font-medium text-bg disabled:opacity-60">
          {pending ? "One moment…" : mode === "in" ? "Sign in" : "Create account"}
        </button>
        <button
          type="button"
          onClick={() => (setMode(mode === "in" ? "up" : "in"), setError(null))}
          className="mt-4 w-full text-center text-[13px] text-muted hover:text-ink"
        >
          {mode === "in" ? "First time? Create the owner account" : "Already set up? Sign in"}
        </button>
      </form>
    </main>
  );
}
