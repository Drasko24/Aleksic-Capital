'use client';

import { useState } from 'react';

interface NumberFieldProps {
  id: string;
  label: string;
  value: number | undefined;
  placeholder: string;
  disabled?: boolean;
  className?: string;
  describedBy?: string;
  /** Called on blur or Enter with the parsed value (undefined when empty). */
  onCommit: (value: number | undefined) => void;
  /** Accept 0 (e.g. ground floor). */
  allowZero?: boolean;
}

const parse = (raw: string, allowZero: boolean) => {
  const digits = raw.replace(/\D/g, '');
  if (!digits) return undefined;
  const n = Number(digits);
  return n > 0 || (allowZero && n === 0) ? n : undefined;
};

/** Numeric text input that applies its value when the visitor leaves it or presses Enter. */
export function NumberField({ id, label, value, placeholder, disabled, className, describedBy, onCommit, allowZero = false }: NumberFieldProps) {
  const [text, setText] = useState(value === undefined ? '' : String(value));
  // Follow external changes (reset, chip removal, back/forward navigation).
  const [synced, setSynced] = useState(value);
  if (value !== synced) {
    setSynced(value);
    setText(value === undefined ? '' : String(value));
  }

  const commit = () => {
    const next = parse(text, allowZero);
    if (next !== value) onCommit(next);
  };

  return (
    <>
      <label htmlFor={id} className="visually-hidden">
        {label}
      </label>
      <input
        id={id}
        className={className}
        inputMode="numeric"
        autoComplete="off"
        placeholder={placeholder}
        value={text}
        disabled={disabled}
        aria-describedby={describedBy}
        onChange={(e) => setText(e.target.value)}
        onBlur={commit}
        onKeyDown={(e) => {
          if (e.key === 'Enter') {
            e.preventDefault();
            commit();
          }
        }}
      />
    </>
  );
}
