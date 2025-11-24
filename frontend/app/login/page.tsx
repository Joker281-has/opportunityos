"use client";

import { ChangeEvent, FormEvent, useState } from "react";
import { useRouter } from "next/navigation";
import { setStoredUserId } from "../../lib/user";

const emailKey = "opportunityos.email";
const nameKey = "opportunityos.name";

const LoginPage = () => {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [name, setName] = useState("");

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();

    if (!email || !name) {
      return;
    }

    const id = typeof crypto !== "undefined" && "randomUUID" in crypto
      ? crypto.randomUUID()
      : `user-${Date.now()}`;

    setStoredUserId(id);

    if (typeof window !== "undefined") {
      window.localStorage.setItem(emailKey, email);
      window.localStorage.setItem(nameKey, name);
    }

    router.push("/onboarding");
  };

  return (
    <div className="mx-auto flex max-w-xl flex-col gap-8 rounded-2xl border border-slate-800 bg-slate-900/40 p-12 text-slate-200">
      <div>
        <h1 className="text-2xl font-semibold text-slate-50">Welcome to OpportunityOS</h1>
        <p className="mt-2 text-sm text-slate-400">
          Sign in with your email to access your personalized opportunity feed.
        </p>
      </div>
      <form className="flex flex-col gap-6" onSubmit={handleSubmit}>
        <label className="flex flex-col gap-2 text-sm">
          <span className="text-xs uppercase tracking-wide text-slate-400">Name</span>
          <input
            className="rounded-xl border border-slate-700 bg-slate-800 px-4 py-3 text-sm text-slate-100 focus:border-primary-500 focus:outline-none"
            placeholder="Opportunity Builder"
            value={name}
            onChange={(event: ChangeEvent<HTMLInputElement>) => setName(event.target.value)}
            required
          />
        </label>
        <label className="flex flex-col gap-2 text-sm">
          <span className="text-xs uppercase tracking-wide text-slate-400">Email</span>
          <input
            className="rounded-xl border border-slate-700 bg-slate-800 px-4 py-3 text-sm text-slate-100 focus:border-primary-500 focus:outline-none"
            type="email"
            placeholder="founder@example.com"
            value={email}
            onChange={(event: ChangeEvent<HTMLInputElement>) => setEmail(event.target.value)}
            required
          />
        </label>
        <button
          type="submit"
          className="rounded-full bg-primary-600 px-6 py-3 text-sm font-semibold text-white transition hover:bg-primary-500"
        >
          Enter OpportunityOS
        </button>
      </form>
    </div>
  );
};

export default LoginPage;
