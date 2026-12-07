import React, { useEffect, useState } from 'react';
import { Sparkles, Cpu, Layers, GitBranch, ShieldCheck, X } from 'lucide-react';
import { StackMatchLogo } from '../brand/StackMatchLogo';

export interface AiProcessingPanelProps {
  isActive: boolean;
  mode?: 'inline' | 'card' | 'overlay';
  title?: string;
  backendStage?: string | null;
  onCancel?: () => void;
}

const INITIAL_STEPS = [
  'Understanding your project requirements...',
  'Analyzing your product scope and objectives...',
];

const DETAILED_STEPS = [
  { label: 'Evaluating technical constraints and trade-offs...', icon: Cpu },
  { label: 'Comparing suitable technologies for your architecture...', icon: Layers },
  { label: 'Designing tailored system topology and roadmap...', icon: GitBranch },
  { label: 'Validating structured AI output for completeness...', icon: ShieldCheck },
];

/**
 * Animated StackMatch AI Processing component implementing the 5-second UI threshold:
 * - 0–5s: Clean initial processing animation with immediate feedback
 * - >5s: Transitions smoothly to detailed multi-stage progress animation without fabricating results
 * - Indeterminate progress animation (never uses misleading percentages)
 */
export const AiProcessingPanel: React.FC<AiProcessingPanelProps> = ({
  isActive,
  mode = 'card',
  title = 'StackMatch AI is thinking',
  backendStage,
  onCancel,
}) => {
  const [elapsedMs, setElapsedMs] = useState(0);
  const [stepIndex, setStepIndex] = useState(0);

  useEffect(() => {
    if (!isActive) {
      setElapsedMs(0);
      setStepIndex(0);
      return;
    }

    const startedAt = Date.now();
    const timer = setInterval(() => {
      const elapsed = Date.now() - startedAt;
      setElapsedMs(elapsed);
      setStepIndex(Math.floor(elapsed / 2600));
    }, 250);

    return () => clearInterval(timer);
  }, [isActive]);

  if (!isActive) return null;

  const isExtendedWait = elapsedMs >= 5000;
  const elapsedSeconds = Math.floor(elapsedMs / 1000);

  const initialMsg = INITIAL_STEPS[stepIndex % INITIAL_STEPS.length];
  const detailedStep = DETAILED_STEPS[stepIndex % DETAILED_STEPS.length];
  const DetailedIcon = detailedStep.icon;

  const displayMessage =
    backendStage && backendStage.trim()
      ? backendStage
      : isExtendedWait
      ? detailedStep.label
      : initialMsg;

  if (mode === 'inline') {
    return (
      <div
        role="status"
        aria-live="polite"
        className={`rounded-2xl border transition-all duration-300 shadow-2xs max-w-2xl ${
          isExtendedWait
            ? 'bg-white border-[#BFDBFE] p-4 space-y-3'
            : 'bg-white border-[#E5E7EB] p-3.5 space-y-2.5'
        }`}
      >
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="relative w-7 h-7 rounded-lg bg-[#EFF6FF] border border-[#BFDBFE] flex items-center justify-center shrink-0">
              <Sparkles className="w-3.5 h-3.5 text-[#2563EB] animate-pulse motion-reduce:animate-none" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <span className="text-xs font-bold text-[#111827]">{title}</span>
                {isExtendedWait && (
                  <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-[#EFF6FF] text-[#2563EB] border border-[#BFDBFE]">
                    Deep Analysis • {elapsedSeconds}s
                  </span>
                )}
              </div>
              <p className="text-xs text-[#4B5563] truncate">{displayMessage}</p>
            </div>
          </div>

          {onCancel && (
            <button
              type="button"
              onClick={onCancel}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-[#D1D5DB] text-[11px] font-semibold text-[#374151] hover:bg-[#F3F4F6] hover:text-[#111827] transition-colors cursor-pointer shrink-0"
              aria-label="Cancel AI request"
            >
              <X className="w-3 h-3" />
              Cancel
            </button>
          )}
        </div>

        {/* Indeterminate shimmer progress track */}
        <div className="w-full h-1.5 rounded-full bg-[#F3F4F6] overflow-hidden relative">
          <div className="h-full w-2/5 rounded-full bg-gradient-to-r from-[#2563EB] via-[#111827] to-[#2563EB] animate-ai-indeterminate motion-reduce:animate-none motion-reduce:w-full motion-reduce:opacity-60" />
        </div>

        {isExtendedWait && (
          <div className="flex flex-wrap items-center gap-2 pt-0.5 text-[10px] text-[#687280]">
            {DETAILED_STEPS.map((st, idx) => {
              const active = idx === stepIndex % DETAILED_STEPS.length;
              return (
                <span
                  key={st.label}
                  className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md border transition-colors ${
                    active
                      ? 'bg-[#111827] text-white border-[#111827] font-semibold'
                      : 'bg-[#F9FAFB] text-[#687280] border-[#E5E7EB]'
                  }`}
                >
                  <st.icon className="w-2.5 h-2.5" />
                  {st.label.split(' ')[0]} {st.label.split(' ')[1]}
                </span>
              );
            })}
            <span className="ml-auto text-[#9CA3AF]">Live inference in progress — waiting for real AI response</span>
          </div>
        )}
      </div>
    );
  }

  return (
    <div
      role="status"
      aria-live="polite"
      className={`rounded-2xl border transition-all duration-300 shadow-sm ${
        isExtendedWait
          ? 'bg-[#111827] text-white border-[#1F2937] p-5 sm:p-6 space-y-4'
          : 'bg-white text-[#111827] border-[#E5E7EB] p-5 space-y-3'
      }`}
    >
      <div className="flex items-start justify-between gap-4">
        <div className="flex items-center gap-3.5">
          <div
            className={`relative w-11 h-11 rounded-xl flex items-center justify-center shrink-0 ${
              isExtendedWait
                ? 'bg-[#1F2937] border border-[#374151]'
                : 'bg-[#EFF6FF] border border-[#BFDBFE]'
            }`}
          >
            {isExtendedWait ? (
              <DetailedIcon className="w-5 h-5 text-[#60A5FA] animate-pulse motion-reduce:animate-none" />
            ) : (
              <StackMatchLogo variant="mark" size="sm" />
            )}
            <span className="absolute -top-1 -right-1 w-2.5 h-2.5 rounded-full bg-[#2563EB] animate-ping motion-reduce:animate-none" />
            <span className="absolute -top-1 -right-1 w-2.5 h-2.5 rounded-full bg-[#2563EB]" />
          </div>

          <div className="space-y-0.5">
            <div className="flex flex-wrap items-center gap-2">
              <h4 className="text-sm font-bold tracking-tight">{title}</h4>
              <span
                className={`text-[10px] font-semibold px-2 py-0.5 rounded-full ${
                  isExtendedWait
                    ? 'bg-[#1D4ED8]/30 text-[#93C5FD] border border-[#2563EB]/40'
                    : 'bg-[#EFF6FF] text-[#2563EB] border border-[#BFDBFE]'
                }`}
              >
                {isExtendedWait ? `Detailed AI Synthesis • ${elapsedSeconds}s` : 'Analyzing Request'}
              </span>
            </div>
            <p className={`text-xs ${isExtendedWait ? 'text-[#D1D5DB]' : 'text-[#4B5563]'}`}>
              {displayMessage}
            </p>
          </div>
        </div>

        {onCancel && (
          <button
            type="button"
            onClick={onCancel}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold border transition-colors cursor-pointer shrink-0 ${
              isExtendedWait
                ? 'border-[#374151] text-[#D1D5DB] hover:bg-[#1F2937] hover:text-white'
                : 'border-[#D1D5DB] text-[#374151] hover:bg-[#F3F4F6]'
            }`}
          >
            <X className="w-3.5 h-3.5" />
            Cancel
          </button>
        )}
      </div>

      {/* Indeterminate shimmer bar */}
      <div
        className={`w-full h-1.5 rounded-full overflow-hidden relative ${
          isExtendedWait ? 'bg-[#1F2937]' : 'bg-[#F3F4F6]'
        }`}
      >
        <div
          className={`h-full w-2/5 rounded-full animate-ai-indeterminate motion-reduce:animate-none motion-reduce:w-full motion-reduce:opacity-70 ${
            isExtendedWait
              ? 'bg-gradient-to-r from-[#3B82F6] via-[#60A5FA] to-[#3B82F6]'
              : 'bg-gradient-to-r from-[#2563EB] via-[#111827] to-[#2563EB]'
          }`}
        />
      </div>

      {isExtendedWait && (
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 pt-1">
          {DETAILED_STEPS.map((st, idx) => {
            const active = idx === stepIndex % DETAILED_STEPS.length;
            return (
              <div
                key={st.label}
                className={`px-2.5 py-2 rounded-lg border text-[11px] flex items-center gap-1.5 transition-all ${
                  active
                    ? 'bg-[#1D4ED8]/25 border-[#3B82F6] text-white font-semibold'
                    : 'bg-[#1F2937]/60 border-[#374151] text-[#9CA3AF]'
                }`}
              >
                <st.icon className="w-3.5 h-3.5 shrink-0" />
                <span className="truncate">{st.label.replace('...', '')}</span>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
