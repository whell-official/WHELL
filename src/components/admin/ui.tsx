"use client";
import * as React from 'react';
import * as DialogPrimitive from '@radix-ui/react-dialog';
import * as TabsPrimitive from '@radix-ui/react-tabs';
import * as SwitchPrimitive from '@radix-ui/react-switch';
import * as CheckboxPrimitive from '@radix-ui/react-checkbox';
import * as SelectPrimitive from '@radix-ui/react-select';
import * as DropdownPrimitive from '@radix-ui/react-dropdown-menu';
import * as TooltipPrimitive from '@radix-ui/react-tooltip';
import { Check, ChevronDown, ChevronRight, X, Search, Inbox, LoaderCircle } from 'lucide-react';
import { cn } from '@/lib/admin/cn';

type ButtonProps = React.ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: 'primary' | 'secondary' | 'ghost' | 'danger' | 'outline' | 'lime';
  size?: 'sm' | 'md' | 'icon';
  loading?: boolean;
};

export function Button({
  variant = 'secondary',
  size = 'md',
  type = 'button',
  loading = false,
  disabled,
  className,
  children,
  ...props
}: ButtonProps) {
  return (
    <button
      type={type}
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      className={cn('btn', `btn-${variant}`, `btn-${size}`, className)}
      {...props}
    >
      {loading && <LoaderCircle size={14} className="animate-spin shrink-0" />}
      {children}
    </button>
  );
}

export function Card({ className, children, ...props }: React.HTMLAttributes<HTMLDivElement>) {
  return <div className={cn('card', className)} {...props}>{children}</div>;
}

export function CardHeader({
  title,
  subtitle,
  action,
  className,
}: {
  title: React.ReactNode;
  subtitle?: React.ReactNode;
  action?: React.ReactNode;
  className?: string;
}) {
  return (
    <div className={cn('flex items-start justify-between gap-4 border-b border-[var(--border-subtle)] px-5 py-4', className)}>
      <div className="min-w-0">
        <h3 className="font-display text-[15px] font-semibold tracking-tight text-[var(--text)]">{title}</h3>
        {subtitle && <p className="mt-0.5 text-[12px] text-[var(--muted)]">{subtitle}</p>}
      </div>
      {action}
    </div>
  );
}

const badgeTones: Record<string, string> = {
  neutral: 'bg-[var(--surface-3)] text-[var(--muted)] border-[var(--border)]',
  success: 'bg-[rgba(52,211,153,0.12)] text-[var(--success)] border-[rgba(52,211,153,0.28)]',
  warning: 'bg-[rgba(251,191,36,0.12)] text-[var(--warning)] border-[rgba(251,191,36,0.28)]',
  error: 'bg-[rgba(248,113,113,0.12)] text-[var(--error)] border-[rgba(248,113,113,0.28)]',
  info: 'bg-[rgba(96,165,250,0.12)] text-[var(--info)] border-[rgba(96,165,250,0.28)]',
  lime: 'bg-[rgba(53,69,30,0.65)] text-[var(--accent)] border-[rgba(200,244,90,0.32)]',
};

export function Badge({
  children,
  tone = 'neutral',
  className,
}: {
  children: React.ReactNode;
  tone?: keyof typeof badgeTones | string;
  className?: string;
}) {
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[11px] font-medium tracking-[0.02em]',
        badgeTones[tone] || badgeTones.neutral,
        className
      )}
    >
      {children}
    </span>
  );
}

export function statusTone(status: string) {
  const s = status.toUpperCase();
  if (['PUBLISHED', 'PAID', 'DELIVERED', 'APPROVED', 'ACTIVE', 'LIVE', 'CONNECTED', 'SUCCESS', 'COMPLETED', 'RECEIVED'].includes(s)) return 'success';
  if (['PENDING', 'DRAFT', 'REQUESTED', 'SCHEDULED', 'INVITED', 'PROCESSING', 'PACKED', 'PAUSED', 'CONFIGURED'].includes(s)) return 'warning';
  if (['ARCHIVED', 'CANCELLED', 'REFUNDED', 'REJECTED', 'FAILED', 'DISCONNECTED', 'SUSPENDED', 'EXPIRED', 'RETURNED'].includes(s)) return 'error';
  if (['SHIPPED', 'OUT_FOR_DELIVERY', 'RETURN_REQUESTED', 'PREVIEW', 'SANDBOX'].includes(s)) return 'info';
  return 'neutral';
}

export function StatusBadge({ value }: { value: string }) {
  return <Badge tone={statusTone(value)}>{value.replace(/_/g, ' ')}</Badge>;
}

export const inputClass =
  'w-full h-[38px] rounded-[8px] border border-[var(--border)] bg-[var(--bg-secondary)] px-3 py-2 text-[14px] text-[var(--text)] outline-none transition placeholder:text-[var(--faint)] hover:border-[var(--border-strong)] focus:border-[var(--accent)] focus:ring-2 focus:ring-[rgba(200,244,90,0.16)] disabled:opacity-50 disabled:cursor-not-allowed';

export function Input(props: React.InputHTMLAttributes<HTMLInputElement>) {
  return <input {...props} className={cn(inputClass, props.className)} />;
}

export function Textarea(props: React.TextareaHTMLAttributes<HTMLTextAreaElement>) {
  return <textarea {...props} className={cn(inputClass, 'h-auto min-h-[96px] py-2.5 resize-y', props.className)} />;
}

export function Field({
  label,
  hint,
  error,
  required,
  children,
  className,
}: {
  label: string;
  hint?: string;
  error?: string;
  required?: boolean;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <label className={cn('block space-y-1.5', className)}>
      <span className="block text-[12px] font-medium text-[var(--muted)]">
        {label}
        {required && <span className="ml-1 text-[var(--accent)]" aria-hidden="true">*</span>}
      </span>
      {children}
      {error && <span className="block text-[12px] text-[var(--error)]" role="alert">{error}</span>}
      {!error && hint && <span className="block text-[12px] text-[var(--faint)]">{hint}</span>}
    </label>
  );
}

export function Select({
  value,
  onValueChange,
  options,
  placeholder = 'Select…',
  disabled,
  className,
}: {
  value?: string;
  onValueChange: (v: string) => void;
  options: { value: string; label: string }[];
  placeholder?: string;
  disabled?: boolean;
  className?: string;
}) {
  return (
    <SelectPrimitive.Root value={value || ''} onValueChange={onValueChange} disabled={disabled}>
      <SelectPrimitive.Trigger className={cn(inputClass, 'flex items-center justify-between gap-2 text-left text-[13px]', className)}>
        <SelectPrimitive.Value placeholder={placeholder} />
        <SelectPrimitive.Icon>
          <ChevronDown size={14} className="text-[var(--muted)] shrink-0" />
        </SelectPrimitive.Icon>
      </SelectPrimitive.Trigger>
      <SelectPrimitive.Portal>
        <SelectPrimitive.Content
          position="popper"
          sideOffset={6}
          className="z-[140] max-h-72 min-w-[var(--radix-select-trigger-width)] overflow-auto rounded-[10px] border border-[var(--border)] bg-[var(--surface-elevated)] p-1 shadow-2xl"
        >
          <SelectPrimitive.Viewport>
            {options.map((o) => (
              <SelectPrimitive.Item
                key={o.value}
                value={o.value}
                className="flex cursor-pointer items-center justify-between gap-2 rounded-[6px] px-3 py-2 text-[13px] text-[var(--text)] outline-none transition-colors data-[highlighted]:bg-[var(--surface-hover)] data-[state=checked]:text-[var(--accent)]"
              >
                <SelectPrimitive.ItemText>{o.label}</SelectPrimitive.ItemText>
                <SelectPrimitive.ItemIndicator>
                  <Check size={14} className="text-[var(--accent)]" />
                </SelectPrimitive.ItemIndicator>
              </SelectPrimitive.Item>
            ))}
          </SelectPrimitive.Viewport>
        </SelectPrimitive.Content>
      </SelectPrimitive.Portal>
    </SelectPrimitive.Root>
  );
}

export function Switch({
  checked,
  onCheckedChange,
  disabled,
}: {
  checked: boolean;
  onCheckedChange: (v: boolean) => void;
  disabled?: boolean;
}) {
  return (
    <SwitchPrimitive.Root
      checked={checked}
      onCheckedChange={onCheckedChange}
      disabled={disabled}
      className="relative h-5 w-9 shrink-0 rounded-full bg-[var(--border-strong)] transition data-[state=checked]:bg-[var(--accent)] focus-visible:outline-2 focus-visible:outline-[var(--accent)] focus-visible:outline-offset-2 disabled:opacity-40"
    >
      <SwitchPrimitive.Thumb className="block h-4 w-4 translate-x-0.5 rounded-full bg-[var(--text-inv)] shadow transition-transform data-[state=checked]:translate-x-[18px]" />
    </SwitchPrimitive.Root>
  );
}

export function Checkbox({
  checked,
  onCheckedChange,
}: {
  checked: boolean | 'indeterminate';
  onCheckedChange: (v: boolean) => void;
}) {
  return (
    <CheckboxPrimitive.Root
      checked={checked}
      onCheckedChange={(v) => onCheckedChange(v === true)}
      className="flex h-4 w-4 items-center justify-center rounded-[4px] border border-[var(--border-strong)] bg-[var(--bg-secondary)] transition focus-visible:outline-2 focus-visible:outline-[var(--accent)] focus-visible:outline-offset-2 data-[state=checked]:border-[var(--accent)] data-[state=checked]:bg-[var(--accent)]"
    >
      <CheckboxPrimitive.Indicator>
        <Check size={12} className="text-[var(--accent-text)]" />
      </CheckboxPrimitive.Indicator>
    </CheckboxPrimitive.Root>
  );
}

export function Tip({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <TooltipPrimitive.Provider delayDuration={300}>
      <TooltipPrimitive.Root>
        <TooltipPrimitive.Trigger asChild>{children}</TooltipPrimitive.Trigger>
        <TooltipPrimitive.Portal>
          <TooltipPrimitive.Content
            sideOffset={6}
            className="z-[150] rounded-[6px] border border-[var(--border)] bg-[var(--surface-elevated)] px-2.5 py-1 text-[12px] text-[var(--text)] shadow-xl"
          >
            {label}
          </TooltipPrimitive.Content>
        </TooltipPrimitive.Portal>
      </TooltipPrimitive.Root>
    </TooltipPrimitive.Provider>
  );
}

export function Modal({
  open,
  onOpenChange,
  title,
  description,
  children,
  footer,
  width = 'max-w-lg',
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  title: string;
  description?: string;
  children: React.ReactNode;
  footer?: React.ReactNode;
  width?: string;
}) {
  return (
    <DialogPrimitive.Root open={open} onOpenChange={onOpenChange}>
      <DialogPrimitive.Portal>
        <DialogPrimitive.Overlay className="fixed inset-0 z-[110] bg-black/70 backdrop-blur-[3px]" />
        <DialogPrimitive.Content
          className={cn(
            'fixed left-1/2 top-1/2 z-[111] max-h-[88vh] w-[calc(100%-2rem)] -translate-x-1/2 -translate-y-1/2 overflow-hidden rounded-[14px] border border-[var(--border)] bg-[var(--surface)] shadow-2xl',
            width
          )}
        >
          <div className="flex items-start justify-between gap-4 border-b border-[var(--border-subtle)] px-6 py-4">
            <div className="min-w-0">
              <DialogPrimitive.Title className="font-display text-[18px] font-semibold tracking-tight text-[var(--text)]">
                {title}
              </DialogPrimitive.Title>
              {description && (
                <DialogPrimitive.Description className="mt-1 text-[13px] text-[var(--muted)]">
                  {description}
                </DialogPrimitive.Description>
              )}
            </div>
            <DialogPrimitive.Close
              aria-label="Close dialog"
              className="rounded-[8px] p-1.5 text-[var(--muted)] transition hover:bg-[var(--surface-hover)] hover:text-[var(--text)] focus-visible:outline-2 focus-visible:outline-[var(--accent)]"
            >
              <X size={17} />
            </DialogPrimitive.Close>
          </div>
          <div className="max-h-[64vh] overflow-y-auto px-6 py-5">{children}</div>
          {footer && (
            <div className="flex flex-wrap justify-end gap-2.5 border-t border-[var(--border-subtle)] bg-[var(--bg-secondary)] px-6 py-3.5">
              {footer}
            </div>
          )}
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  );
}

export const Tabs = TabsPrimitive.Root;

export function TabList({ items, className }: { items: { value: string; label: string }[]; className?: string }) {
  return (
    <TabsPrimitive.List className={cn('flex flex-wrap items-center gap-1 border-b border-[var(--border-subtle)]', className)}>
      {items.map((t) => (
        <TabsPrimitive.Trigger
          key={t.value}
          value={t.value}
          className="relative -mb-px border-b-2 border-transparent px-3.5 py-2.5 text-[13px] font-medium text-[var(--muted)] transition hover:text-[var(--text)] data-[state=active]:border-[var(--accent)] data-[state=active]:text-[var(--text)]"
        >
          {t.label}
        </TabsPrimitive.Trigger>
      ))}
    </TabsPrimitive.List>
  );
}

export const TabContent = ({ value, children, className }: { value: string; children: React.ReactNode; className?: string }) => (
  <TabsPrimitive.Content value={value} className={cn('pt-5', className)}>
    {children}
  </TabsPrimitive.Content>
);

export function Dropdown({
  trigger,
  items,
  align = 'end',
}: {
  trigger: React.ReactNode;
  items: { label: string; icon?: React.ReactNode; onSelect?: () => void; danger?: boolean; disabled?: boolean }[];
  align?: 'start' | 'end';
}) {
  return (
    <DropdownPrimitive.Root>
      <DropdownPrimitive.Trigger asChild>{trigger}</DropdownPrimitive.Trigger>
      <DropdownPrimitive.Portal>
        <DropdownPrimitive.Content
          align={align}
          sideOffset={6}
          className="z-[140] min-w-[196px] rounded-[10px] border border-[var(--border)] bg-[var(--surface-elevated)] p-1 shadow-2xl"
        >
          {items.map((item, i) => (
            <DropdownPrimitive.Item
              key={i}
              disabled={item.disabled}
              onSelect={item.onSelect}
              className={cn(
                'flex cursor-pointer items-center gap-2.5 rounded-[6px] px-3 py-2 text-[13px] outline-none transition-colors data-[disabled]:cursor-not-allowed data-[disabled]:opacity-45 data-[highlighted]:bg-[var(--surface-hover)]',
                item.danger ? 'text-[var(--error)]' : 'text-[var(--text)]'
              )}
            >
              {item.icon}
              {item.label}
            </DropdownPrimitive.Item>
          ))}
        </DropdownPrimitive.Content>
      </DropdownPrimitive.Portal>
    </DropdownPrimitive.Root>
  );
}

export function PageHeader({
  eyebrow,
  title,
  description,
  actions,
}: {
  eyebrow?: string;
  title: string;
  description?: string;
  actions?: React.ReactNode;
}) {
  return (
    <div className="mb-7 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
      <div className="min-w-0">
        {eyebrow && (
          <p className="mb-1.5 text-[12px] font-medium tracking-[0.04em] text-[var(--accent)]">
            {eyebrow}
          </p>
        )}
        <h1 className="font-display text-[28px] font-bold leading-[1.15] tracking-tight text-[var(--text)] md:text-[32px]">
          {title}
        </h1>
        {description && (
          <p className="mt-1.5 max-w-2xl text-[14px] leading-relaxed text-[var(--muted)]">{description}</p>
        )}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2.5">{actions}</div>}
    </div>
  );
}

export function Toolbar({ children, className }: { children: React.ReactNode; className?: string }) {
  return <div className={cn('flex flex-wrap items-center gap-2.5', className)}>{children}</div>;
}

export function SearchInput({
  value,
  onChange,
  placeholder = 'Search…',
  className,
}: {
  value: string;
  onChange: (v: string) => void;
  placeholder?: string;
  className?: string;
}) {
  return (
    <div className={cn('relative', className)}>
      <Search size={15} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[var(--faint)]" />
      <Input value={value} onChange={(e) => onChange(e.target.value)} placeholder={placeholder} className="pl-9 text-[13px]" />
    </div>
  );
}

export function EmptyState({
  icon,
  title,
  description,
  action,
}: {
  icon?: React.ReactNode;
  title: string;
  description?: string;
  action?: React.ReactNode;
}) {
  return (
    <div className="flex flex-col items-center justify-center px-6 py-14 text-center">
      <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-[12px] border border-[var(--border)] bg-[var(--bg-secondary)] text-[var(--muted)]">
        {icon || <Inbox size={20} />}
      </div>
      <p className="font-display text-[15px] font-semibold text-[var(--text)]">{title}</p>
      {description && <p className="mt-1 max-w-md text-[13px] leading-relaxed text-[var(--muted)]">{description}</p>}
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}

export function Skeleton({ className }: { className?: string }) {
  return <div className={cn('animate-pulse rounded-[8px] bg-[var(--surface-elevated)]', className)} />;
}

export function Spinner({ size = 16 }: { size?: number }) {
  return <LoaderCircle size={size} className="animate-spin" />;
}

export function ConfirmDialog({
  open,
  onOpenChange,
  title,
  description,
  confirmLabel = 'Confirm',
  danger,
  onConfirm,
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  title: string;
  description: string;
  confirmLabel?: string;
  danger?: boolean;
  onConfirm: () => void;
}) {
  return (
    <Modal
      open={open}
      onOpenChange={onOpenChange}
      title={title}
      description={description}
      width="max-w-md"
      footer={
        <>
          <Button onClick={() => onOpenChange(false)}>Cancel</Button>
          <Button
            variant={danger ? 'danger' : 'primary'}
            onClick={() => {
              onConfirm();
              onOpenChange(false);
            }}
          >
            {confirmLabel}
          </Button>
        </>
      }
    >
      <div className="rounded-[8px] border border-[var(--border-subtle)] bg-[var(--bg-secondary)] p-3.5 text-[13px] text-[var(--muted)]">
        This action is recorded in the audit log.
      </div>
    </Modal>
  );
}

export function StatDelta({ value }: { value: number }) {
  const positive = value >= 0;
  return (
    <span className={cn('font-mono text-[12px] font-medium', positive ? 'text-[var(--success)]' : 'text-[var(--error)]')}>
      {positive ? '+' : ''}
      {value.toFixed(1)}%
    </span>
  );
}

export function Breadcrumb({ items }: { items: string[] }) {
  return (
    <div className="flex items-center gap-1.5 text-[13px] text-[var(--faint)]">
      {items.map((item, i) => (
        <React.Fragment key={i}>
          {i > 0 && <ChevronRight size={13} />}
          <span className={i === items.length - 1 ? 'font-medium text-[var(--text)]' : ''}>{item}</span>
        </React.Fragment>
      ))}
    </div>
  );
}

export function SectionTitle({ children, action }: { children: React.ReactNode; action?: React.ReactNode }) {
  return (
    <div className="mb-3.5 flex items-center justify-between gap-3">
      <h2 className="font-display text-[18px] font-semibold tracking-tight text-[var(--text)]">{children}</h2>
      {action}
    </div>
  );
}

export function DataTable({
  headers,
  rows,
  empty,
}: {
  headers: string[];
  rows: React.ReactNode[][];
  empty?: string;
}) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[600px] text-left text-[13px]">
        <thead>
          <tr className="border-b border-[var(--border)] bg-[var(--bg-secondary)] text-[12px] font-medium text-[var(--muted)]">
            {headers.map((h) => (
              <th key={h} className="px-4 py-3 font-medium">
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.length ? (
            rows.map((row, i) => (
              <tr
                key={i}
                className="border-b border-[var(--border-subtle)] transition-colors hover:bg-[var(--surface-hover)]/60"
              >
                {row.map((cell, j) => (
                  <td key={j} className="px-4 py-3.5 align-middle text-[var(--text)]">
                    {cell}
                  </td>
                ))}
              </tr>
            ))
          ) : (
            <tr>
              <td colSpan={headers.length} className="px-4 py-12 text-center text-[13px] text-[var(--muted)]">
                {empty || 'No records found.'}
              </td>
            </tr>
          )}
        </tbody>
      </table>
    </div>
  );
}
