import React, { forwardRef } from 'react';
import { Loader2 } from 'lucide-react';

export interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: 'primary' | 'secondary' | 'outline' | 'ghost' | 'danger' | 'accent';
  size?: 'sm' | 'md' | 'lg';
  isLoading?: boolean;
  leftIcon?: React.ReactNode;
  rightIcon?: React.ReactNode;
}

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(
  (
    {
      children,
      variant = 'primary',
      size = 'md',
      isLoading = false,
      leftIcon,
      rightIcon,
      disabled,
      className = '',
      ...props
    },
    ref
  ) => {
    const baseStyles =
      'inline-flex items-center justify-center font-medium rounded-lg transition-subtle select-none focus:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 disabled:opacity-50 disabled:pointer-events-none cursor-pointer active:scale-[0.98]';

    const sizeStyles = {
      sm: 'text-xs px-3 py-1.5 min-h-[34px] gap-1.5',
      md: 'text-sm px-4 py-2 min-h-[40px] gap-2',
      lg: 'text-base px-5 py-2.5 min-h-[44px] gap-2.5',
    };

    const variantStyles = {
      primary:
        'bg-[#111827] text-white hover:bg-[#1f2937] focus-visible:ring-[#111827] active:bg-[#030712] shadow-xs hover:shadow-sm',
      accent:
        'bg-[#2563EB] text-white hover:bg-[#1D4ED8] focus-visible:ring-[#2563EB] active:bg-[#1E40AF] shadow-xs hover:shadow-sm',
      secondary:
        'bg-white text-[#374151] border border-[#D1D5DB] hover:bg-[#F9FAFB] hover:border-[#9CA3AF] focus-visible:ring-[#9CA3AF] shadow-2xs hover:shadow-xs',
      outline:
        'bg-transparent text-[#111827] border border-[#D1D5DB] hover:bg-[#F3F4F6] hover:border-[#9CA3AF] focus-visible:ring-[#111827]',
      ghost:
        'bg-transparent text-[#374151] hover:bg-[#F3F4F6] hover:text-[#111827] focus-visible:ring-[#9CA3AF]',
      danger:
        'bg-[#DC2626] text-white hover:bg-[#B91C1C] focus-visible:ring-[#DC2626] shadow-xs hover:shadow-sm',
    };

    return (
      <button
        ref={ref}
        disabled={disabled || isLoading}
        aria-busy={isLoading}
        className={`${baseStyles} ${sizeStyles[size]} ${variantStyles[variant]} ${className}`}
        {...props}
      >
        {isLoading ? (
          <Loader2 className="w-4 h-4 animate-spin shrink-0" aria-hidden="true" />
        ) : (
          leftIcon && <span className="inline-flex shrink-0" aria-hidden="true">{leftIcon}</span>
        )}
        <span className="truncate">{children}</span>
        {!isLoading && rightIcon && (
          <span className="inline-flex shrink-0" aria-hidden="true">{rightIcon}</span>
        )}
      </button>
    );
  }
);

Button.displayName = 'Button';
