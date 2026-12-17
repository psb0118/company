import React, { useEffect, useState } from 'react';

type Tone = 'default' | 'positive' | 'negative' | 'warning' | 'accent' | 'muted' | 'gold';

const toneText: Record<Tone, string> = {
  default: 'text-slate-100',
  positive: 'text-emerald-400',
  negative: 'text-rose-400',
  warning: 'text-amber-300',
  accent: 'text-cyan-300',
  muted: 'text-slate-400',
  gold: 'text-gold-400',
};

export function Panel({
  title,
  subtitle,
  actions,
  children,
  className = '',
  bodyClassName = '',
}: {
  title?: React.ReactNode;
  subtitle?: React.ReactNode;
  actions?: React.ReactNode;
  children: React.ReactNode;
  className?: string;
  bodyClassName?: string;
}) {
  return (
    <section className={`min-w-0 rounded-xl border border-white/5 bg-ink-900/80 shadow-panel ${className}`}>
      {(title || actions) && (
        <header className="flex flex-wrap items-start justify-between gap-3 border-b border-white/5 px-4 py-3">
          <div>
            {title && <h2 className="text-sm font-semibold tracking-wide text-slate-100">{title}</h2>}
            {subtitle && <p className="mt-0.5 text-xs leading-relaxed text-slate-500">{subtitle}</p>}
          </div>
          {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
        </header>
      )}
      <div className={`p-4 ${bodyClassName}`}>{children}</div>
    </section>
  );
}

export function Button({
  children,
  variant = 'primary',
  size = 'md',
  className = '',
  type = 'button',
  ...rest
}: React.ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: 'primary' | 'secondary' | 'ghost' | 'danger' | 'gold';
  size?: 'sm' | 'md';
}) {
  const base =
    'inline-flex items-center justify-center gap-1.5 rounded-md font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-40';
  const sizes = { sm: 'px-2.5 py-1 text-xs', md: 'px-3.5 py-2 text-sm' };
  const variants = {
    primary: 'bg-cyan-500/90 text-ink-950 hover:bg-cyan-400',
    secondary: 'border border-white/10 bg-white/5 text-slate-200 hover:bg-white/10',
    ghost: 'text-slate-400 hover:bg-white/5 hover:text-slate-200',
    danger: 'border border-rose-500/30 bg-rose-500/10 text-rose-300 hover:bg-rose-500/20',
    gold: 'bg-gold-500 text-ink-950 hover:bg-gold-400',
  };
  return (
    <button type={type} className={`${base} ${sizes[size]} ${variants[variant]} ${className}`} {...rest}>
      {children}
    </button>
  );
}

export function Stat({
  label,
  value,
  hint,
  tone = 'default',
  icon,
  className = '',
}: {
  label: React.ReactNode;
  value: React.ReactNode;
  hint?: React.ReactNode;
  tone?: Tone;
  icon?: React.ReactNode;
  className?: string;
}) {
  return (
    <div className={`rounded-lg border border-white/5 bg-ink-850/80 px-3.5 py-3 ${className}`}>
      <div className="flex items-center justify-between gap-2">
        <span className="text-[11px] font-medium uppercase tracking-wider text-slate-500">{label}</span>
        {icon && <span className="text-sm opacity-80">{icon}</span>}
      </div>
      <div className={`tabular mt-1.5 text-xl font-semibold leading-tight ${toneText[tone]}`}>{value}</div>
      {hint && <div className="mt-1 text-[11px] leading-snug text-slate-500">{hint}</div>}
    </div>
  );
}

export function Badge({
  children,
  tone = 'default',
  className = '',
}: {
  children: React.ReactNode;
  tone?: Tone;
  className?: string;
}) {
  const tones: Record<Tone, string> = {
    default: 'border-white/10 bg-white/5 text-slate-300',
    positive: 'border-emerald-500/20 bg-emerald-500/10 text-emerald-300',
    negative: 'border-rose-500/20 bg-rose-500/10 text-rose-300',
    warning: 'border-amber-500/25 bg-amber-500/10 text-amber-300',
    accent: 'border-cyan-500/25 bg-cyan-500/10 text-cyan-300',
    muted: 'border-white/5 bg-white/[0.02] text-slate-500',
    gold: 'border-gold-500/25 bg-gold-500/10 text-gold-400',
  };
  return (
    <span className={`inline-flex items-center gap-1 rounded border px-1.5 py-0.5 text-[11px] font-medium ${tones[tone]} ${className}`}>
      {children}
    </span>
  );
}

export function Progress({
  value,
  tone = 'accent',
  className = '',
  height = 'h-1.5',
}: {
  value: number;
  tone?: 'accent' | 'positive' | 'warning' | 'negative' | 'gold';
  className?: string;
  height?: string;
}) {
  const colors = {
    accent: 'bg-cyan-400',
    positive: 'bg-emerald-400',
    warning: 'bg-amber-400',
    negative: 'bg-rose-400',
    gold: 'bg-gold-500',
  };
  return (
    <div className={`w-full overflow-hidden rounded-full bg-white/10 ${height} ${className}`}>
      <div className={`h-full rounded-full transition-all ${colors[tone]}`} style={{ width: `${Math.min(100, Math.max(0, value * 100))}%` }} />
    </div>
  );
}

export function Field({
  label,
  hint,
  children,
  className = '',
}: {
  label: React.ReactNode;
  hint?: React.ReactNode;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <label className={`block ${className}`}>
      <span className="mb-1 block text-xs font-medium text-slate-400">{label}</span>
      {children}
      {hint && <span className="mt-1 block text-[11px] leading-snug text-slate-500">{hint}</span>}
    </label>
  );
}

export const inputClass =
  'w-full rounded-md border border-white/10 bg-ink-950/70 px-3 py-2 text-sm text-slate-100 outline-none transition-colors placeholder:text-slate-600 focus:border-cyan-500/60 disabled:opacity-50';

export function TextInput(props: React.InputHTMLAttributes<HTMLInputElement>) {
  return <input {...props} className={`${inputClass} ${props.className ?? ''}`} />;
}

export function TextArea(props: React.TextareaHTMLAttributes<HTMLTextAreaElement>) {
  return <textarea {...props} className={`${inputClass} min-h-[80px] resize-y ${props.className ?? ''}`} />;
}

export function SelectInput(props: React.SelectHTMLAttributes<HTMLSelectElement>) {
  return <select {...props} className={`${inputClass} ${props.className ?? ''}`} />;
}

export function Modal({
  open,
  title,
  subtitle,
  onClose,
  children,
  footer,
  wide = false,
}: {
  open: boolean;
  title: React.ReactNode;
  subtitle?: React.ReactNode;
  onClose: () => void;
  children: React.ReactNode;
  footer?: React.ReactNode;
  wide?: boolean;
}) {
  useEffect(() => {
    if (!open) return;
    const handler = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, [open, onClose]);

  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4" onMouseDown={onClose}>
      <div
        className={`rise max-h-[88vh] w-full overflow-y-auto rounded-xl border border-white/10 bg-ink-900 shadow-2xl ${wide ? 'max-w-3xl' : 'max-w-lg'}`}
        onMouseDown={(event) => event.stopPropagation()}
      >
        <header className="sticky top-0 z-10 flex items-start justify-between gap-4 border-b border-white/5 bg-ink-900 px-5 py-4">
          <div>
            <h3 className="text-base font-semibold text-slate-100">{title}</h3>
            {subtitle && <p className="mt-0.5 text-xs text-slate-500">{subtitle}</p>}
          </div>
          <Button variant="ghost" size="sm" onClick={onClose} aria-label="닫기">
            ✕
          </Button>
        </header>
        <div className="px-5 py-4">{children}</div>
        {footer && <footer className="flex justify-end gap-2 border-t border-white/5 px-5 py-3">{footer}</footer>}
      </div>
    </div>
  );
}

export function ConfirmButton({
  children,
  confirmLabel = '정말 실행',
  onConfirm,
  disabled,
  variant = 'danger',
  size = 'sm',
}: {
  children: React.ReactNode;
  confirmLabel?: string;
  onConfirm: () => void;
  disabled?: boolean;
  variant?: 'danger' | 'primary' | 'secondary' | 'gold';
  size?: 'sm' | 'md';
}) {
  const [armed, setArmed] = useState(false);
  useEffect(() => {
    if (!armed) return;
    const timer = setTimeout(() => setArmed(false), 4000);
    return () => clearTimeout(timer);
  }, [armed]);
  return (
    <Button
      variant={armed ? variant : 'secondary'}
      size={size}
      disabled={disabled}
      onClick={() => {
        if (!armed) {
          setArmed(true);
          return;
        }
        setArmed(false);
        onConfirm();
      }}
    >
      {armed ? confirmLabel : children}
    </Button>
  );
}

export function Table({ children, className = '' }: { children: React.ReactNode; className?: string }) {
  return (
    <div className={`overflow-x-auto ${className}`}>
      <table className="w-full min-w-[560px] border-collapse text-left text-xs">{children}</table>
    </div>
  );
}

export function Th({ children, className = '', align = 'left' }: { children?: React.ReactNode; className?: string; align?: 'left' | 'right' | 'center' }) {
  return (
    <th className={`border-b border-white/5 px-2.5 py-2 text-[11px] font-medium uppercase tracking-wider text-slate-500 text-${align} ${className}`}>
      {children}
    </th>
  );
}

export function Td({
  children,
  className = '',
  align = 'left',
  colSpan,
}: {
  children?: React.ReactNode;
  className?: string;
  align?: 'left' | 'right' | 'center';
  colSpan?: number;
}) {
  return (
    <td colSpan={colSpan} className={`border-b border-white/[0.03] px-2.5 py-2 align-middle text-slate-300 text-${align} ${className}`}>
      {children}
    </td>
  );
}

export function Empty({ title, hint }: { title: string; hint?: string }) {
  return (
    <div className="flex flex-col items-center justify-center gap-1 rounded-lg border border-dashed border-white/10 bg-white/[0.015] px-4 py-10 text-center">
      <div className="text-sm font-medium text-slate-400">{title}</div>
      {hint && <div className="max-w-md text-xs leading-relaxed text-slate-600">{hint}</div>}
    </div>
  );
}

export function Tabs<T extends string>({
  tabs,
  value,
  onChange,
}: {
  tabs: Array<{ id: T; label: string }>;
  value: T;
  onChange: (id: T) => void;
}) {
  return (
    <div className="flex flex-wrap gap-1 rounded-lg border border-white/5 bg-ink-950/60 p-1">
      {tabs.map((tab) => (
        <button
          key={tab.id}
          onClick={() => onChange(tab.id)}
          className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
            value === tab.id ? 'bg-cyan-500/15 text-cyan-300' : 'text-slate-500 hover:text-slate-300'
          }`}
        >
          {tab.label}
        </button>
      ))}
    </div>
  );
}

export function KeyValue({ label, value, tone = 'default' }: { label: React.ReactNode; value: React.ReactNode; tone?: Tone }) {
  return (
    <div className="flex items-baseline justify-between gap-3 border-b border-white/[0.04] py-1.5 last:border-0">
      <span className="text-xs text-slate-500">{label}</span>
      <span className={`tabular text-right text-xs font-medium ${toneText[tone]}`}>{value}</span>
    </div>
  );
}

export function SectionTitle({ children, hint }: { children: React.ReactNode; hint?: React.ReactNode }) {
  return (
    <div className="mb-3">
      <h2 className="text-lg font-semibold tracking-tight text-slate-100">{children}</h2>
      {hint && <p className="mt-0.5 text-xs text-slate-500">{hint}</p>}
    </div>
  );
}

export function InfoNote({ children, tone = 'accent' }: { children: React.ReactNode; tone?: 'accent' | 'warning' | 'negative' | 'muted' }) {
  const styles = {
    accent: 'border-cyan-500/20 bg-cyan-500/[0.06] text-cyan-100/80',
    warning: 'border-amber-500/25 bg-amber-500/[0.06] text-amber-100/80',
    negative: 'border-rose-500/25 bg-rose-500/[0.06] text-rose-100/80',
    muted: 'border-white/5 bg-white/[0.02] text-slate-400',
  };
  return <div className={`rounded-lg border px-3 py-2 text-xs leading-relaxed ${styles[tone]}`}>{children}</div>;
}
