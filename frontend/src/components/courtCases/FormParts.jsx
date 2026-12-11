import React from 'react';
import { Plus, Trash2 } from 'lucide-react';

// Layout pieces shared by the court case form and its High Court petitions editor

// Numbered card for each part of the form (I–III)
export function Section({ id, step, title, subtitle, icon: Icon, children }) {
  return (
    <section id={id} className="scroll-mt-24 bg-[#FFFDF7] border border-rule rounded-xl shadow-soft">
      <header className="flex items-center gap-3.5 px-5 lg:px-7 py-4 border-b border-rule/70 bg-[#FAF6ED] rounded-t-xl">
        <span className="w-9 h-9 rounded-lg bg-[#000E89] text-white flex items-center justify-center font-serif font-semibold text-[14px] shadow-sm flex-shrink-0">
          {step}
        </span>
        <div className="min-w-0">
          <h3 className="text-[17px] font-serif font-semibold text-ink-text leading-tight">{title}</h3>
          {subtitle && <p className="text-[12.5px] text-ink-text-soft mt-0.5">{subtitle}</p>}
        </div>
        {Icon && <Icon className="ml-auto w-5 h-5 text-ink-text-faint flex-shrink-0 hidden sm:block" />}
      </header>
      <div className="px-5 lg:px-7 py-6 space-y-7">{children}</div>
    </section>
  );
}

// Small labelled group of related fields inside a section
export function Group({ title, hint, action, children }) {
  return (
    <div>
      <div className="flex items-end justify-between gap-3 mb-3 pb-2 border-b border-dashed border-rule/80 flex-wrap">
        <div>
          <h4 className="font-sans text-[11.5px] font-semibold uppercase tracking-[0.09em] text-brass">{title}</h4>
          {hint && <p className="text-[12px] text-ink-text-soft mt-0.5">{hint}</p>}
        </div>
        {action}
      </div>
      {children}
    </div>
  );
}

// `invalid` marks a required field left empty after a save was tried
export function Field({ label, required, invalid, hint, help, className = '', labelClassName = '', children }) {
  return (
    <div className={`flex flex-col gap-1.5 min-w-0 ${invalid ? 'field-invalid' : ''} ${className}`} data-invalid={invalid ? 'true' : undefined}>
      <div className="flex items-baseline justify-between gap-2">
        <label className={`text-[13px] font-semibold ${invalid ? 'text-brick' : 'text-ink-text'} ${labelClassName}`}>
          {label}
          {required && <span className="text-brick ml-0.5" title="Required">*</span>}
        </label>
        {hint && <span className="text-[11px] text-ink-text-faint whitespace-nowrap">{hint}</span>}
      </div>
      {children}
      {invalid && <p className="text-[11.5px] font-semibold text-brick leading-snug">Required</p>}
      {help && <p className="text-[11.5px] text-ink-text-faint leading-snug">{help}</p>}
    </div>
  );
}

export const RowNumber = ({ n }) => (
  <span className="inline-flex w-6 h-6 rounded-full bg-[#F2EDE2] text-[11px] font-semibold text-ink-text-soft items-center justify-center">{n}</span>
);

export const RemoveRowButton = ({ onClick, label }) => (
  <button
    type="button"
    onClick={onClick}
    title={label}
    aria-label={label}
    className="p-1.5 rounded-lg text-ink-text-faint hover:text-brick hover:bg-brick-bg transition-colors"
  >
    <Trash2 className="w-4 h-4" />
  </button>
);

export const AddRowButton = ({ onClick, disabled, label }) => (
  <button
    type="button"
    onClick={onClick}
    disabled={disabled}
    className="mt-2.5 w-full flex items-center justify-center gap-1.5 py-2.5 rounded-lg border border-dashed border-[#B7A876] text-[13px] font-medium text-[#000E89] bg-white/60
      hover:bg-[#EEF2FB] hover:border-[#000E89]/50 transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
  >
    <Plus className="w-4 h-4" /> {label}
  </button>
);

export const thClass = 'py-2.5 px-3 text-left text-[11px] font-semibold uppercase tracking-[0.06em] text-ink-text-soft';
