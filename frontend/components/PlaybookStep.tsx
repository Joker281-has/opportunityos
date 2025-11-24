import type { PlaybookStep as PlaybookStepType } from "../lib/api";

interface PlaybookStepProps {
  step: PlaybookStepType;
}

const PlaybookStep = ({ step }: PlaybookStepProps) => {
  return (
    <div className="flex gap-4 rounded-xl border border-slate-800 bg-slate-900/40 p-4">
      <span className="flex h-10 w-10 items-center justify-center rounded-full bg-primary-600/40 text-sm font-semibold text-primary-200">
        {step.stepNumber}
      </span>
      <p className="text-sm leading-relaxed text-slate-200">{step.content}</p>
    </div>
  );
};

export default PlaybookStep;
