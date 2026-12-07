import React, { useEffect, useRef } from 'react';
import { ArrowRight, Menu, Sparkles } from 'lucide-react';
import { ProgressIndicator } from '../components/ui/ProgressIndicator';
import { AiProcessingPanel } from '../components/ui/AiProcessingPanel';
import { ChatMessage } from '../components/chat/ChatMessage';
import { ChatInput } from '../components/chat/ChatInput';
import { Button } from '../components/ui/Button';
import { Badge } from '../components/ui/Badge';
import { Message, Project } from '../types';

export interface DiscussionPageProps {
  project: Project;
  messages: Message[];
  onSendMessage: (content: string) => void;
  isLoading?: boolean;
  streamingText?: string;
  streamingModel?: string | null;
  onCancelAiChat?: () => void;
  onViewProjectPlan: () => void;
  onGeneratePlan?: () => Promise<void>;
  onCancelPlanGeneration?: () => void;
  isGeneratingPlan?: boolean;
  planGenerationStage?: string | null;
  onOpenMobileSidebar?: () => void;
  onRetryMessage?: (message: Message) => void;
  onRestoreDraft?: (content: string) => void;
  draftText?: string;
  onDraftChange?: (val: string) => void;
}

export const DiscussionPage: React.FC<DiscussionPageProps> = ({
  project,
  messages,
  onSendMessage,
  isLoading = false,
  streamingText = '',
  streamingModel = null,
  onCancelAiChat,
  onViewProjectPlan,
  onGeneratePlan,
  onCancelPlanGeneration,
  isGeneratingPlan = false,
  planGenerationStage = null,
  onOpenMobileSidebar,
  onRetryMessage,
  onRestoreDraft,
  draftText,
  onDraftChange,
}) => {
  const messagesEndRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, isLoading, streamingText, isGeneratingPlan]);

  const hasUserMessages = messages.some((m) => m.role === 'user');

  return (
    <div className="flex-1 flex flex-col h-full bg-[#F9FAFB] overflow-hidden">
      {/* Discussion Top Bar */}
      <div className="min-h-16 px-4 sm:px-6 py-2.5 bg-white border-b border-[#E5E7EB] flex items-center justify-between gap-3 shrink-0">
        <div className="flex items-center gap-3 min-w-0 flex-1">
          {onOpenMobileSidebar && (
            <button
              onClick={onOpenMobileSidebar}
              className="lg:hidden p-1.5 text-[#687280] hover:text-[#111827] rounded-md shrink-0 cursor-pointer"
              aria-label="Open sidebar"
            >
              <Menu className="w-5 h-5" />
            </button>
          )}
          <div className="min-w-0">
            <div className="flex items-center gap-2 min-w-0">
              <h2 className="text-sm sm:text-base font-bold text-[#111827] truncate max-w-[160px] sm:max-w-[260px] xl:max-w-xs">
                {project.name}
              </h2>
              <Badge variant="highlight" size="sm" className="whitespace-nowrap shrink-0">
                Live AI Studio
              </Badge>
            </div>
            <p className="text-[11px] text-[#687280] hidden sm:block truncate">
              Real-time scoping &amp; architectural reasoning via OpenCode AI
            </p>
          </div>
        </div>

        {/* Center Progress Steps (Desktop Wide) */}
        <div className="hidden 2xl:flex items-center shrink-0">
          <ProgressIndicator currentStage={project.currentStage} />
        </div>

        {/* Right CTA Actions */}
        <div className="flex items-center gap-2 shrink-0">
          {onGeneratePlan && (
            <Button
              variant="accent"
              size="sm"
              onClick={onGeneratePlan}
              isLoading={isGeneratingPlan}
              leftIcon={<Sparkles className="w-3.5 h-3.5" />}
              className="whitespace-nowrap"
            >
              <span className="hidden md:inline">Generate Complete Plan</span>
              <span className="md:hidden">Generate</span>
            </Button>
          )}

          <Button
            variant="secondary"
            size="sm"
            onClick={onViewProjectPlan}
            rightIcon={<ArrowRight className="w-3.5 h-3.5" />}
            className="whitespace-nowrap"
          >
            <span className="hidden md:inline">View Project Plan</span>
            <span className="md:hidden">Plan</span>
          </Button>
        </div>
      </div>

      {/* Responsive Stage Progress Strip */}
      <div className="2xl:hidden bg-[#FAFAFA] border-b border-[#E5E7EB] px-4 py-2 flex justify-center overflow-x-auto no-scrollbar shrink-0">
        <ProgressIndicator currentStage={project.currentStage} />
      </div>

      {/* Messages Scroll Area */}
      <div className="flex-1 overflow-y-auto px-4 sm:px-6 py-6 space-y-4 max-w-4xl w-full mx-auto">
        <div className="text-center py-2">
          <span className="text-[11px] text-[#687280] bg-white border border-[#E5E7EB] px-3.5 py-1.5 rounded-full shadow-2xs font-medium">
            Live AI Scoping Session • Describe your idea, users, constraints, or goals naturally
          </span>
        </div>

        {messages.map((msg) => (
          <ChatMessage
            key={msg.id}
            message={msg}
            onSelectSuggestion={(suggestion) => onSendMessage(suggestion)}
            onRetryMessage={onRetryMessage}
            onRestoreDraft={onRestoreDraft}
          />
        ))}

        {/* Progressive Live Streaming Message */}
        {isLoading && streamingText && (
          <ChatMessage
            message={{
              id: 'streaming_preview',
              projectId: project.id,
              role: 'assistant',
              content: streamingText,
              timestamp: new Date().toISOString(),
              metadata: {
                isLiveAi: true,
                model: streamingModel || undefined,
                streaming: true,
              },
            }}
          />
        )}

        {/* Animated AI Processing Panel (0-5s initial -> >5s detailed progress) */}
        {isLoading && !streamingText && (
          <AiProcessingPanel
            isActive={true}
            mode="inline"
            title="StackMatch AI is analyzing your message"
            onCancel={onCancelAiChat}
          />
        )}

        {/* Plan Generation Banner when ready */}
        {hasUserMessages && onGeneratePlan && !isGeneratingPlan && !isLoading && (
          <div className="mt-6 p-4 rounded-xl bg-white border border-[#D1D5DB] shadow-2xs flex flex-col sm:flex-row sm:items-center justify-between gap-4 animate-in fade-in">
            <div className="flex items-start gap-3">
              <div className="w-8 h-8 rounded-lg bg-[#EFF6FF] text-[#2563EB] flex items-center justify-center shrink-0 mt-0.5">
                <Sparkles className="w-4 h-4" />
              </div>
              <div>
                <h4 className="text-xs sm:text-sm font-bold text-[#111827]">
                  Ready to synthesize your complete AI engineering plan?
                </h4>
                <p className="text-[11px] text-[#687280] mt-0.5">
                  Generate tailored requirements, evaluated tech stack, custom system architecture, and AI-estimated roadmap.
                </p>
              </div>
            </div>
            <Button
              variant="accent"
              size="sm"
              onClick={onGeneratePlan}
              className="shrink-0"
              leftIcon={<Sparkles className="w-3.5 h-3.5" />}
            >
              Generate Complete Plan
            </Button>
          </div>
        )}

        {isGeneratingPlan && (
          <AiProcessingPanel
            isActive={true}
            mode="card"
            title="Generating Complete AI Engineering Plan"
            backendStage={planGenerationStage}
            onCancel={onCancelPlanGeneration}
          />
        )}

        <div ref={messagesEndRef} />
      </div>

      {/* Input Dock at Bottom */}
      <div className="p-4 bg-white/90 backdrop-blur-md border-t border-[#E5E7EB] shrink-0">
        <div className="max-w-4xl mx-auto">
          <ChatInput
            onSend={onSendMessage}
            isLoading={isLoading || isGeneratingPlan}
            placeholder="Describe your idea, users, scale, budget, or reply to the questions above..."
            draftText={draftText}
            onDraftChange={onDraftChange}
          />
          <div className="flex items-center justify-between text-[11px] text-[#9CA3AF] mt-2 px-1">
            <span>Press Enter to send, Shift + Enter for new line</span>
            <span className="hidden sm:inline">Powered by live OpenCode AI inference • No mock responses</span>
          </div>
        </div>
      </div>
    </div>
  );
};
