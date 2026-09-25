import type { TextField } from '@/lib/form/schema';
import s from './FormField.module.css';

interface Props {
  name: TextField;
  label: string;
  hint?: string;
  type?: 'text' | 'email';
  multiline?: boolean;
  autoComplete?: string;
  inputMode?: 'url' | 'email' | 'text';
  maxLength: number;
  required: boolean;
  requiredText: string;
  error?: string | undefined;
}

export function FormField(p: Props) {
  const id = `f-${p.name}`;
  const describedBy = [p.hint ? `${id}-hint` : null, `${id}-error`].filter(Boolean).join(' ');
  const common = {
    id,
    name: p.name,
    maxLength: p.maxLength,
    required: p.required,
    'aria-describedby': describedBy,
    'aria-invalid': p.error ? true : undefined,
  } as const;
  return (
    <div className={s.field} data-field={p.name}>
      <label htmlFor={id}>
        {p.label} <span className={s.fieldReq}>({p.requiredText})</span>
      </label>
      {p.hint && (
        <p id={`${id}-hint`} className={s.fieldHint}>
          {p.hint}
        </p>
      )}
      {p.multiline ? (
        <textarea {...common} rows={p.name === 'message' ? 6 : 3} />
      ) : (
        <input
          {...common}
          type={p.type ?? 'text'}
          autoComplete={p.autoComplete}
          inputMode={p.inputMode}
          spellCheck={p.type === 'email' || p.inputMode === 'url' ? false : undefined}
        />
      )}
      <p id={`${id}-error`} className="field__error">
        {p.error}
      </p>
    </div>
  );
}
