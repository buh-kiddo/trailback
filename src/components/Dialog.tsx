import { useEffect, useId, useRef, useState, type FormEvent } from 'react';
import { Icon, type IconName } from './Icon.tsx';


export interface DialogAction {
  label: string;
  /** 'quiet' is a low-key closing action (e.g. Close at the end of a menu). */
  tone?: 'primary' | 'danger' | 'plain' | 'quiet';
  /** Shown before the label in list menus. */
  icon?: IconName;
  /** In list menus, starts a new group of related actions (extra space above). */
  groupStart?: boolean;
  /** Receives the text field's value when the dialog has one. */
  onSelect?: (value: string) => void;
}

export interface DialogSpec {
  title: string;
  message?: string;
  input?: { label: string; initialValue: string; maxLength?: number; placeholder?: string };
  /** The last action is the default: it runs when the user presses Enter. */
  actions: DialogAction[];
  /** 'list' stacks the actions full width, for menus with several choices. */
  layout?: 'row' | 'list';
  /** Leave the map clear (no dimming or blur), when the dialog is about what the map shows. */
  seeThrough?: boolean;
}

interface DialogProps {
  spec: DialogSpec;
  onClose: () => void;
}

/** Bottom-sheet dialog. Replaces alert/confirm/prompt, which phones render poorly. */
export function Dialog({ spec, onClose }: DialogProps) {
  const [value, setValue] = useState(spec.input?.initialValue ?? '');
  const inputRef = useRef<HTMLInputElement>(null);
  const firstButtonRef = useRef<HTMLButtonElement>(null);
  const titleId = useId();

  useEffect(() => {
    if (inputRef.current) {
      inputRef.current.focus();
      inputRef.current.select();
    } else {
      firstButtonRef.current?.focus();
    }
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const run = (action: DialogAction) => {
    onClose();
    action.onSelect?.(value.trim());
  };

  const onSubmit = (e: FormEvent) => {
    e.preventDefault();
    const fallback = spec.actions[spec.actions.length - 1];
    if (fallback) run(fallback);
  };

  return (
    <div className={`dialog-backdrop${spec.seeThrough ? ' dialog-backdrop--clear' : ''}`} onClick={(e) => e.target === e.currentTarget && onClose()}>
      <form className="dialog" role="dialog" aria-modal="true" aria-labelledby={titleId} onSubmit={onSubmit}>
        <h2 id={titleId}>{spec.title}</h2>
        {spec.message && <p>{spec.message}</p>}
        {spec.input && (
          <label className="field">
            <span>{spec.input.label}</span>
            <input
              ref={inputRef}
              value={value}
              maxLength={spec.input.maxLength ?? 40}
              placeholder={spec.input.placeholder}
              onChange={(e) => setValue(e.target.value)}
            />
          </label>
        )}
        <div className={`dialog__actions${spec.layout === 'list' ? ' dialog__actions--list' : ''}`}>
          {spec.actions.map((action, i) => (
            <button
              key={action.label}
              ref={i === 0 ? firstButtonRef : undefined}
              type={i === spec.actions.length - 1 ? 'submit' : 'button'}
              className={`btn btn--${action.tone ?? 'plain'}${action.groupStart ? ' btn--group-start' : ''}`}
              onClick={i === spec.actions.length - 1 ? undefined : () => run(action)}
            >
              {action.icon && <Icon name={action.icon} size={20} />}
              {action.label}
            </button>
          ))}
        </div>
      </form>
    </div>
  );
}
