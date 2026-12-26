import React, { useEffect, useState } from 'react';
import { X } from 'lucide-react';

export function PageHead({
  title,
  sub,
  action,
}: {
  title: React.ReactNode;
  sub?: string;
  action?: React.ReactNode;
}) {
  return (
    <div className="page-head">
      <div>
        <h1>{title}</h1>
        {sub ? <div className="sub">{sub}</div> : null}
      </div>
      {action ? <div className="quick-actions">{action}</div> : null}
    </div>
  );
}

export function StatCard({
  label,
  value,
  note,
}: {
  label: string;
  value: React.ReactNode;
  note?: string;
}) {
  return (
    <div className="stat">
      <div className="stat-label">{label}</div>
      <div className="stat-value">{value}</div>
      {note ? <div className="stat-note">{note}</div> : null}
    </div>
  );
}

export function DataTable({
  headers,
  children,
  isEmpty,
  emptyText,
}: {
  headers: string[];
  children: React.ReactNode;
  isEmpty?: boolean;
  emptyText?: string;
}) {
  return (
    <div className="table-wrap">
      <table className="ilmaya-table">
        <thead>
          <tr>
            {headers.map((h, i) => (
              <th key={i}>{h}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {isEmpty ? (
            <tr>
              <td className="empty" colSpan={headers.length}>
                {emptyText || 'No records yet'}
              </td>
            </tr>
          ) : (
            children
          )}
        </tbody>
      </table>
    </div>
  );
}

export function Modal({
  title,
  onClose,
  children,
  maxWidth = 760,
  zIndex = 40,
}: {
  title: React.ReactNode;
  onClose: () => void;
  children: React.ReactNode;
  maxWidth?: number;
  zIndex?: number;
}) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  return (
    <div
      className="modal-backdrop"
      style={{ zIndex }}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="modal" style={{ width: `min(${maxWidth}px, 100%)` }}>
        <div className="modal-head">
          <h2>{title}</h2>
          <button type="button" className="close" onClick={onClose} aria-label="Close">
            <X size={18} style={{ display: 'inline' }} />
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}

export interface NameAutocompleteOption {
  id?: string;
  name: string;
  meta?: string;
  sub?: string;
  tone?: 'danger' | 'success' | 'neutral';
}

export function NameAutocomplete({
  value,
  onChange,
  options,
  onSelectOption,
  placeholder,
  required,
  autoFocus,
  newHintLabel,
}: {
  value: string;
  onChange: (next: string) => void;
  options: NameAutocompleteOption[];
  onSelectOption?: (option: NameAutocompleteOption) => void;
  placeholder?: string;
  required?: boolean;
  autoFocus?: boolean;
  newHintLabel?: string;
}) {
  const [open, setOpen] = useState(false);
  const query = value.trim().toLowerCase();
  const matched = query
    ? options.filter(
        (opt) =>
          opt.name.toLowerCase().includes(query) ||
          (opt.sub ? opt.sub.toLowerCase().includes(query) : false)
      )
    : options;
  const hasExact =
    Boolean(query) && options.some((opt) => opt.name.toLowerCase() === query);
  const showMenu = open && (matched.length > 0 || (Boolean(query) && !hasExact && Boolean(newHintLabel)));

  return (
    <div className="relative">
      <input
        className="field"
        autoComplete="off"
        autoFocus={autoFocus}
        required={required}
        value={value}
        placeholder={placeholder}
        onFocus={() => setOpen(true)}
        onBlur={() => setTimeout(() => setOpen(false), 150)}
        onChange={(e) => {
          onChange(e.target.value);
          setOpen(true);
        }}
      />
      {showMenu ? (
        <div className="absolute left-0 right-0 top-full z-30 mt-1 max-h-48 overflow-y-auto rounded-xl border border-[#d8b66a] bg-[#fffdf9] shadow-lg divide-y divide-[#eadfe0]">
          {matched.map((opt, idx) => (
            <button
              key={opt.id || `${opt.name}_${idx}`}
              type="button"
              onMouseDown={(e) => {
                e.preventDefault();
                onChange(opt.name);
                onSelectOption?.(opt);
                setOpen(false);
              }}
              className="w-full px-3 py-2 text-left flex items-center justify-between gap-2 text-[13.5px] text-[#30232a] hover:bg-[#f5e8c9]/65 transition-colors cursor-pointer"
            >
              <span className="min-w-0">
                <span className="block truncate font-medium">{opt.name}</span>
                {opt.sub ? <span className="block truncate text-[11px] text-[#897b7e]">{opt.sub}</span> : null}
              </span>
              {opt.meta ? (
                <span
                  className={`text-[11.5px] whitespace-nowrap shrink-0 ${
                    opt.tone === 'danger'
                      ? 'font-semibold text-[#b33b4c]'
                      : opt.tone === 'success'
                      ? 'text-[#52794b]'
                      : 'text-[#897b7e]'
                  }`}
                >
                  {opt.meta}
                </span>
              ) : null}
            </button>
          ))}
          {query && !hasExact && newHintLabel ? (
            <div className="px-3 py-2 text-[12px] text-[#650b2c] bg-[#fff8f0]">
              {newHintLabel} <b>{value.trim()}</b>
            </div>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}

