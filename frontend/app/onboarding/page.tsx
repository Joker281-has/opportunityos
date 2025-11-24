"use client";

import { ChangeEvent, FormEvent, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { initProfile } from "../../lib/api";
import { getStoredUserId, setStoredUserId } from "../../lib/user";

const emailKey = "opportunityos.email";
const nameKey = "opportunityos.name";

const parseList = (value: string) =>
  value
    .split(",")
    .map((item) => item.trim())
    .filter(Boolean);

const OnboardingPage = () => {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [name, setName] = useState("");
  const [skills, setSkills] = useState("Product Strategy, Community Building");
  const [interests, setInterests] = useState("Future of Work, Creator Economy");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (typeof window === "undefined") {
      return;
    }

    setEmail(window.localStorage.getItem(emailKey) ?? "");
    setName(window.localStorage.getItem(nameKey) ?? "");
  }, []);

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();

    if (!email || !name) {
      setError("Name and email are required.");
      return;
    }

    try {
      setIsSubmitting(true);
      setError(null);

      const response = await initProfile({
        email,
        name,
        skills: parseList(skills),
        interests: parseList(interests),
        userId: getStoredUserId() ?? undefined,
      });

      setStoredUserId(response.id);

      if (typeof window !== "undefined") {
        window.localStorage.setItem(emailKey, response.email);
        window.localStorage.setItem(nameKey, response.name);
      }

      router.push("/dashboard");
    } catch (submissionError) {
      setError((submissionError as Error).message);
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="mx-auto flex max-w-2xl flex-col gap-8 rounded-2xl border border-slate-800 bg-slate-900/40 p-10 text-slate-200">
      <div>
        <h1 className="text-2xl font-semibold text-slate-50">Personalize your radar</h1>
        <p className="mt-2 text-sm text-slate-400">
          Share your skills and interests so OpportunityOS can craft tailored opportunities.
        </p>
      </div>
      <form className="flex flex-col gap-6" onSubmit={handleSubmit}>
        <label className="flex flex-col gap-2 text-sm">
          <span className="text-xs uppercase tracking-wide text-slate-400">Skills</span>
          <textarea
            className="h-24 rounded-xl border border-slate-700 bg-slate-800 px-4 py-3 text-sm text-slate-100 focus:border-primary-500 focus:outline-none"
            value={skills}
            onChange={(event: ChangeEvent<HTMLTextAreaElement>) =>
              setSkills(event.target.value)}
          />
          <span className="text-xs text-slate-500">
            Comma-separated list (e.g. Product Strategy, Growth Ops).
          </span>
        </label>
        <label className="flex flex-col gap-2 text-sm">
          <span className="text-xs uppercase tracking-wide text-slate-400">Interests</span>
          <textarea
            className="h-24 rounded-xl border border-slate-700 bg-slate-800 px-4 py-3 text-sm text-slate-100 focus:border-primary-500 focus:outline-none"
            value={interests}
            onChange={(event: ChangeEvent<HTMLTextAreaElement>) =>
              setInterests(event.target.value)}
          />
        </label>
        {error && <p className="text-sm text-rose-400">{error}</p>}
        <button
          type="submit"
          className="rounded-full bg-primary-600 px-6 py-3 text-sm font-semibold text-white transition hover:bg-primary-500 disabled:cursor-not-allowed disabled:bg-slate-700"
          disabled={isSubmitting}
        >
          {isSubmitting ? "Calibrating..." : "Generate My Opportunities"}
        </button>
      </form>
    </div>
  );
};

export default OnboardingPage;
