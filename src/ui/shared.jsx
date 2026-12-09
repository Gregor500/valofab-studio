import paths from './icons.json';
import React, { createContext, useContext, useEffect, useId, useRef, useState } from 'react';
import fieldDefinitions from './fieldDefinitions.json';

export const Workspace = createContext(null);
export const useWorkspace = () => useContext(Workspace);
export const fmt = (n, digits = 2) => (Number.isFinite(n) ? Number(n.toFixed(digits)).toString() : '—');
export const clone = value => structuredClone(value);
export const uid = prefix => `${prefix}-${globalThis.crypto?.randomUUID?.() || Math.random().toString(36).slice(2)}`;

export function Icon({ name, size = 17, ...props }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" {...props}>
      <path d={paths[name] || paths.file} />
    </svg>
  );
}
export function Button({ icon, children, label, className = '', active, variant, ...props }) {
  return (
    <button className={`button ${variant || ''} ${active ? 'active' : ''} ${className}`} {...props}>
      {icon && <Icon name={icon} />}
      {children ?? label}
    </button>
  );
}
export function IconButton({ icon, label, ...props }) {
  return <Button icon={icon} aria-label={label} title={label} className="icon-button" {...props} />;
}
export function Toggle({ checked, onChange, children, label, ...props }) {
  return (
    <label className="toggle">
      <input type="checkbox" checked={!!checked} onChange={e => onChange(e.target.checked)} {...props} />
      <span className="toggle-track" />
      <span>{children ?? label}</span>
    </label>
  );
}
export function Segment({ options, value, onChange, label }) {
  return (
    <div className="segmented" role="group" aria-label={label}>
      {options.map(option => {
        const id = typeof option === 'string' ? option : option.value;
        return (
          <button type="button" aria-pressed={id === value} key={id} onClick={() => onChange(id)}>
            {typeof option === 'string' ? option : option.label}
          </button>
        );
      })}
    </div>
  );
}
export function NumberField({ label, value, onCommit, min, max, step = 0.1, unit = 'mm', disabled = false, className = '', fieldKey, nullable = false, title }) {
  const id = useId();
  const ws = useWorkspace();
  const key = fieldKey || id;
  const ref = useRef();
  const [raw, setRaw] = useState(value == null ? '' : String(value));
  const [error, setError] = useState('');
  const dirty = useRef(false);
  const base = useRef(value);
  const epoch = useRef(ws?.store?.revision);
  const conflicted = useRef(false);
  const liveValue = useRef(value);
  liveValue.current = value;
  useEffect(() => {
    if (!dirty.current) {
      setRaw(value == null ? '' : String(value));
      base.current = value;
    } else if (!Object.is(value, base.current)) {
      conflicted.current = true;
      setError('Changed elsewhere. Escape restores current value.');
    }
  }, [value]);
  useEffect(() => () => ws?.setDraft?.(key, null), []);
  const discard = () => {
    dirty.current = false;
    conflicted.current = false;
    epoch.current = ws?.store?.revision;
    base.current = liveValue.current;
    setRaw(liveValue.current == null ? '' : String(liveValue.current));
    setError('');
    ws?.setDraft?.(key, null);
  };
  const commit = () => {
    if (!dirty.current) return;
    if (conflicted.current || !Object.is(base.current, value) || epoch.current !== ws?.store?.revision) {
      setError('Changed elsewhere. Escape restores current value.');
      return;
    }
    if (nullable && raw.trim() === '') {
      const result = onCommit(null);
      if (result?.ok === false) {
        setError(result.reason || 'This value is not available.');
        return;
      }
      dirty.current = false;
      ws?.setDraft?.(key, null);
      setError('');
      return;
    }
    if (!/^[+-]?(?:\d+(?:\.\d+)?|\.\d+)(?:[eE][+-]?\d+)?$/.test(raw.trim())) {
      setError('Enter a complete number.');
      return;
    }
    const n = Number(raw);
    if (!Number.isFinite(n) || (min != null && n < min) || (max != null && n > max)) {
      setError(min != null && n < min ? `Minimum ${min}${unit ? ' ' + unit : ''}.` : max != null && n > max ? `Maximum ${max}${unit ? ' ' + unit : ''}.` : 'Enter a finite number.');
      return;
    }
    const result = onCommit(n);
    if (result?.ok === false || result === false) {
      setError(result?.reason || 'This value conflicts with the section.');
      return;
    }
    dirty.current = false;
    base.current = n;
    setRaw(String(n));
    setError('');
    ws?.setDraft?.(key, null);
  };
  return (
    <label className={`number-field ${className} ${error ? 'has-error' : ''}`} title={title}>
      <span className="field-label">{label}</span>
      <span className="number-input">
        <input
          ref={ref}
          inputMode="decimal"
          type="text"
          value={raw}
          disabled={disabled}
          aria-label={typeof label === 'string' ? label : fieldKey}
          aria-invalid={!!error}
          onChange={e => {
            if (!dirty.current) {
              base.current = value;
              epoch.current = ws?.store?.revision;
              conflicted.current = false;
            }
            dirty.current = true;
            setRaw(e.target.value);
            setError('');
            ws?.setDraft?.(key, {
              label,
              focus: () => {
                ws.revealField?.(ref.current);
                requestAnimationFrame(() => {
                  ref.current?.scrollIntoView({ block: 'center' });
                  ref.current?.focus();
                });
              },
              discard,
            });
          }}
          onBlur={commit}
          onKeyDown={e => {
            if (e.key === 'Enter') {
              e.preventDefault();
              commit();
            }
            if (e.key === 'Escape') {
              e.stopPropagation();
              discard();
              ref.current?.blur();
            }
          }}
        />
        {unit && <span className="unit">{unit}</span>}
      </span>
      {error && (
        <span role="alert" className="field-error">
          {error}
        </span>
      )}
    </label>
  );
}
export function SelectField({ label, value, options, onChange, ...props }) {
  const choices = value != null && value !== '' && !options.some(option => (typeof option === 'string' ? option : option.value) === value) ? [{ value, label: `${value} · retained` }, ...options] : options;
  return (
    <label className="select-field">
      <span className="field-label">{label}</span>
      <select aria-label={typeof label === 'string' ? label : undefined} value={value ?? ''} onChange={e => onChange(e.target.value)} {...props}>
        {choices.map(o =>
          typeof o === 'string' ? (
            <option key={o}>{o}</option>
          ) : (
            <option key={o.value} value={o.value}>
              {o.label}
            </option>
          ),
        )}
      </select>
    </label>
  );
}
export function Fields({ values, fields, onChange, columns = true }) {
  return (
    <div className={columns ? 'field-grid' : undefined}>
      {fields.map(item => {
        const config = typeof item === 'string' ? { key: item, ...fieldDefinitions[item] } : item;
        const { key, type, label = key, options, maxLength = 500, ...props } = config;
        const value = values[key];
        if (type === 'select') return <SelectField key={key} label={label} value={value} options={options} onChange={v => onChange(key, v)} />;
        if (type === 'text')
          return (
            <label className="text-field" key={key}>
              <span className="field-label">{label}</span>
              <input key={String(value ?? '')} defaultValue={value ?? ''} maxLength={maxLength} onBlur={e => onChange(key, e.target.value || (props.nullable ? null : ''))} />
            </label>
          );
        return <NumberField key={key} label={label} value={value} onCommit={v => onChange(key, v)} {...props} />;
      })}
    </div>
  );
}
export function Modal({ title, children, onClose, wide, footer, className = '' }) {
  const dialog = useRef();
  const close = useRef(onClose);
  close.current = onClose;
  useEffect(() => {
    const oldFocus = document.activeElement;
    const scroll = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    dialog.current?.showModal();
    const d = dialog.current;
    const cancel = e => {
      e.preventDefault();
      close.current();
    };
    d?.addEventListener('cancel', cancel);
    return () => {
      d?.removeEventListener('cancel', cancel);
      document.body.style.overflow = scroll;
      oldFocus?.focus?.({ preventScroll: true });
    };
  }, []);
  return (
    <dialog
      ref={dialog}
      className={`modal ${wide ? 'wide' : ''} ${className}`}
      onClick={e => {
        if (e.target === e.currentTarget) {
          const r = e.currentTarget.getBoundingClientRect();
          if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) onClose();
        }
      }}>
      <div className="modal-header">
        <h2>{title}</h2>
        <IconButton icon="close" label="Close dialog" onClick={onClose} />
      </div>
      <div className="modal-body">{children}</div>
      {footer && <div className="modal-footer">{footer}</div>}
    </dialog>
  );
}
export function Notice({ children, label, tone = 'info' }) {
  return (
    <div className={`notice ${tone}`} role={tone === 'error' ? 'alert' : undefined}>
      <Icon name={tone === 'error' || tone === 'warning' ? 'warning' : 'info'} />
      <div>{children ?? label}</div>
    </div>
  );
}
export function FieldGroup({ title, children, detail }) {
  return (
    <section className="field-group">
      <h3>{title}</h3>
      {detail && <p className="muted small">{detail}</p>}
      {children}
    </section>
  );
}
export function download(data, name, mime = 'application/octet-stream') {
  const blob = data instanceof Blob ? data : new Blob([data], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 30000);
}
export const safeName = name => (name || 'valofab-job').replace(/[^a-zA-Z0-9_-]/g, '-').slice(0, 80);
