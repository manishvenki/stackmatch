import React, { useRef } from 'react';

export interface TabItem {
  id: string;
  label: string;
  icon?: React.ReactNode;
  count?: number;
}

export interface TabsProps {
  tabs: TabItem[];
  activeTab: string;
  onChange: (id: string) => void;
  className?: string;
  ariaLabel?: string;
}

export const Tabs: React.FC<TabsProps> = ({
  tabs,
  activeTab,
  onChange,
  className = '',
  ariaLabel = 'Navigation Tabs',
}) => {
  const tabsRef = useRef<(HTMLButtonElement | null)[]>([]);

  const handleKeyDown = (e: React.KeyboardEvent, index: number) => {
    if (e.key === 'ArrowRight') {
      e.preventDefault();
      const nextIndex = (index + 1) % tabs.length;
      tabsRef.current[nextIndex]?.focus();
      onChange(tabs[nextIndex].id);
    } else if (e.key === 'ArrowLeft') {
      e.preventDefault();
      const prevIndex = (index - 1 + tabs.length) % tabs.length;
      tabsRef.current[prevIndex]?.focus();
      onChange(tabs[prevIndex].id);
    } else if (e.key === 'Home') {
      e.preventDefault();
      tabsRef.current[0]?.focus();
      onChange(tabs[0].id);
    } else if (e.key === 'End') {
      e.preventDefault();
      const last = tabs.length - 1;
      tabsRef.current[last]?.focus();
      onChange(tabs[last].id);
    }
  };

  return (
    <div
      role="tablist"
      aria-label={ariaLabel}
      className={`border-b border-[#E5E7EB] overflow-x-auto no-scrollbar ${className}`}
    >
      <div className="flex gap-1 min-w-max">
        {tabs.map((tab, idx) => {
          const isActive = tab.id === activeTab;
          return (
            <button
              key={tab.id}
              ref={(el) => { tabsRef.current[idx] = el; }}
              role="tab"
              id={`tab-${tab.id}`}
              aria-selected={isActive}
              aria-controls={`tabpanel-${tab.id}`}
              tabIndex={isActive ? 0 : -1}
              onClick={() => onChange(tab.id)}
              onKeyDown={(e) => handleKeyDown(e, idx)}
              className={`flex items-center gap-1.5 px-2.5 sm:px-3 py-2.5 text-xs sm:text-[13px] font-medium border-b-2 transition-subtle cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-[#111827] focus-visible:rounded-t-md ${
                isActive
                  ? 'border-[#111827] text-[#111827] font-semibold'
                  : 'border-transparent text-[#687280] hover:text-[#111827] hover:border-[#D1D5DB]'
              }`}
            >
              {tab.icon && <span className="shrink-0" aria-hidden="true">{tab.icon}</span>}
              <span>{tab.label}</span>
              {tab.count !== undefined && (
                <span
                  className={`text-xs px-1.5 py-0.5 rounded-full font-semibold transition-colors ${
                    isActive ? 'bg-[#111827] text-white' : 'bg-[#F3F4F6] text-[#687280]'
                  }`}
                >
                  {tab.count}
                </span>
              )}
            </button>
          );
        })}
      </div>
    </div>
  );
};
