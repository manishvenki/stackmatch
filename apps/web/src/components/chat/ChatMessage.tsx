import React, { useState } from 'react';
import { User as UserIcon, Sparkles, AlertCircle, RefreshCw, Edit3, Copy, Check } from 'lucide-react';
import { Message } from '../../types';
import { StackMatchLogo } from '../brand/StackMatchLogo';
import { FollowUpCard } from './FollowUpCard';

export interface ChatMessageProps {
  message: Message;
  onSelectSuggestion?: (suggestion: string) => void;
  onRetryMessage?: (message: Message) => void;
  onRestoreDraft?: (content: string) => void;
}

export const ChatMessage: React.FC<ChatMessageProps> = ({
  message,
  onSelectSuggestion,
  onRetryMessage,
  onRestoreDraft,
}) => {
  const [copied, setCopied] = useState(false);
  const isAssistant = message.role === 'assistant';
  const isFailed = !isAssistant && (message.metadata as any)?.status === 'failed';

  const handleCopy = () => {
    if (navigator?.clipboard?.writeText) {
      navigator.clipboard.writeText(message.content);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    }
  };

  return (
    <div
      className={`flex gap-3 my-4 max-w-3xl ${
        isAssistant ? 'mr-auto' : 'ml-auto flex-row-reverse'
      }`}
    >
      {/* Brand Avatar for AI / User Icon for User */}
      <div className="shrink-0 mt-0.5">
        {isAssistant ? (
          <StackMatchLogo variant="mark" size="sm" />
        ) : (
          <div className={`w-6 h-6 rounded-md flex items-center justify-center text-xs font-semibold ${
            isFailed ? 'bg-[#DC2626] text-white' : 'bg-[#374151] text-white'
          }`}>
            <UserIcon className="w-3.5 h-3.5" />
          </div>
        )}
      </div>

      {/* Message Content Bubble */}
      <div className={`space-y-1.5 max-w-[90%] sm:max-w-xl ${isAssistant ? '' : 'text-right'}`}>
        <div className="flex items-center gap-2 mb-0.5 justify-between">
          <div className="flex items-center gap-2">
            <span className="text-xs font-bold text-[#111827]">
              {isAssistant ? 'StackMatch AI' : 'You'}
            </span>
            <span className="text-[10px] text-[#9CA3AF]">
              {new Date(message.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
            </span>
            {isAssistant && message.metadata?.stage && (
              <span className="text-[9px] font-semibold uppercase tracking-wider bg-[#F3F4F6] text-[#374151] px-1.5 py-0.2 rounded">
                {message.metadata.stage}
              </span>
            )}
            {isAssistant && message.metadata?.isLiveAi && (
              <span className="text-[9px] font-semibold bg-[#EFF6FF] text-[#2563EB] border border-[#BFDBFE] px-1.5 py-0.2 rounded inline-flex items-center gap-1">
                <Sparkles className="w-2.5 h-2.5" />
                {message.metadata.model ? message.metadata.model.split('/').pop() : 'Live AI'}
              </span>
            )}
            {isAssistant && message.metadata?.streaming && (
              <span className="text-[9px] font-semibold text-[#2563EB] animate-pulse motion-reduce:animate-none">
                Streaming...
              </span>
            )}
          </div>
          {isAssistant && (
            <button
              type="button"
              onClick={handleCopy}
              className="text-[#9CA3AF] hover:text-[#111827] text-[11px] flex items-center gap-1 transition-colors px-1.5 py-0.5 rounded hover:bg-[#F3F4F6] cursor-pointer"
              title="Copy message text"
              aria-label="Copy message text"
            >
              {copied ? (
                <>
                  <Check className="w-3 h-3 text-[#16A34A]" />
                  <span className="text-[#16A34A] text-[10px] font-semibold">Copied</span>
                </>
              ) : (
                <>
                  <Copy className="w-3 h-3" />
                  <span className="text-[10px]">Copy</span>
                </>
              )}
            </button>
          )}
        </div>

        <div
          className={`p-4 rounded-xl text-xs sm:text-sm leading-relaxed whitespace-pre-line text-left border transition-all ${
            isAssistant
              ? 'bg-white border-[#E5E7EB] text-[#111827] shadow-subtle'
              : isFailed
              ? 'bg-[#FEF2F2] border-[#FCA5A5] text-[#991B1B] shadow-xs'
              : 'bg-[#111827] border-[#111827] text-white shadow-xs'
          }`}
        >
          {message.content}
        </div>

        {/* Failed Message Recovery Actions */}
        {isFailed && (
          <div className="flex items-center justify-end gap-3 pt-1 text-xs">
            <span className="inline-flex items-center gap-1 text-[#DC2626] font-medium">
              <AlertCircle className="w-3.5 h-3.5" />
              {(message.metadata as any)?.errorText || 'Failed to deliver'}
            </span>
            {onRetryMessage && (
              <button
                type="button"
                onClick={() => onRetryMessage(message)}
                className="inline-flex items-center gap-1 font-bold text-[#2563EB] hover:text-[#1D4ED8] hover:underline cursor-pointer"
              >
                <RefreshCw className="w-3 h-3" />
                Retry
              </button>
            )}
            {onRestoreDraft && (
              <button
                type="button"
                onClick={() => onRestoreDraft(message.content)}
                className="inline-flex items-center gap-1 text-[#4B5563] hover:text-[#111827] hover:underline cursor-pointer"
              >
                <Edit3 className="w-3 h-3" />
                Edit
              </button>
            )}
          </div>
        )}

        {/* Follow-Up Question Card if available */}
        {isAssistant && message.metadata?.followUpQuestion && (
          <FollowUpCard
            question={message.metadata.followUpQuestion}
            onSelectOption={(opt) => onSelectSuggestion && onSelectSuggestion(opt)}
          />
        )}

        {/* Suggested Response Chips */}
        {isAssistant && message.metadata?.suggestedResponses && message.metadata.suggestedResponses.length > 0 && (
          <div className="pt-1 flex flex-wrap gap-1.5 text-left">
            {message.metadata.suggestedResponses.map((chip, idx) => (
              <button
                key={idx}
                onClick={() => onSelectSuggestion && onSelectSuggestion(chip)}
                className="text-xs px-3 py-1.5 rounded-lg bg-white border border-[#D1D5DB] text-[#374151] hover:border-[#111827] hover:text-[#111827] hover:bg-[#F9FAFB] transition-subtle cursor-pointer shadow-2xs font-medium text-left flex items-center gap-1.5"
              >
                <Sparkles className="w-3 h-3 text-[#2563EB]" />
                <span>{chip}</span>
              </button>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};

export default ChatMessage;
