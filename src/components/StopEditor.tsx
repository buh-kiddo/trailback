import { useEffect, useId, useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import { Icon } from './Icon.tsx';
import type { StopDetails } from '../domain/types.ts';
import { usePhotoUrl } from '../hooks/usePhotoUrl.ts';
import { savePhoto } from '../services/storage/photoStore.ts';

interface StopEditorProps {
  title: string;
  /** Map label of the stop, e.g. "C"; used when the name is left empty. */
  label: string;
  initial: StopDetails;
  /** Text above the fields, e.g. why the editor opened. */
  message?: string;
  saveLabel?: string;
  onSave: (details: StopDetails) => void;
  onCancel: () => void;
  onError: (message: string) => void;
}

/**
 * Name, note and photo for a stop: what you'll want to recognise on the way
 * back ("blue gate after the kiosk"). The photo comes from the camera or the
 * gallery and is stored on the phone (see photoStore.ts).
 */
export function StopEditor({ title, label, initial, message, saveLabel = 'Save stop', onSave, onCancel, onError }: StopEditorProps) {
  const [name, setName] = useState(initial.name && initial.name !== label ? initial.name : '');
  const [note, setNote] = useState(initial.note ?? '');
  const [photoId, setPhotoId] = useState(initial.photoId);
  const [newPhoto, setNewPhoto] = useState<File | null>(null);
  const [saving, setSaving] = useState(false);
  const storedUrl = usePhotoUrl(newPhoto ? undefined : photoId);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const nameRef = useRef<HTMLInputElement>(null);
  const titleId = useId();
  // The parent re-renders on every GPS fix; keep the latest callback without re-running effects.
  const cancelRef = useRef(onCancel);
  cancelRef.current = onCancel;

  useEffect(() => {
    nameRef.current?.focus();
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && cancelRef.current();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  // A preview URL for a newly picked photo, released when replaced or closed.
  useEffect(() => {
    if (!newPhoto) {
      setPreviewUrl(null);
      return;
    }
    const url = URL.createObjectURL(newPhoto);
    setPreviewUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [newPhoto]);

  const shownUrl = previewUrl ?? storedUrl;

  const onPick = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (file) setNewPhoto(file);
  };

  const removePhoto = () => {
    setNewPhoto(null);
    setPhotoId(undefined);
  };

  const onSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (saving) return;
    setSaving(true);
    try {
      const finalPhotoId = newPhoto ? await savePhoto(newPhoto) : photoId;
      onSave({ name: name.trim() || label, note: note.trim() || undefined, photoId: finalPhotoId });
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Could not save the photo.');
      setSaving(false);
    }
  };

  return (
    <div className="dialog-backdrop" onClick={(e) => e.target === e.currentTarget && onCancel()}>
      <form className="dialog stop-editor" role="dialog" aria-modal="true" aria-labelledby={titleId} onSubmit={onSubmit}>
        <h2 id={titleId}>
          <span className="stop-badge" aria-hidden="true">
            {label}
          </span>
          {title}
        </h2>
        {message && <p>{message}</p>}

        <label className="field">
          <span>Name</span>
          <input ref={nameRef} value={name} placeholder={`Stop ${label}`} maxLength={40} onChange={(e) => setName(e.target.value)} />
        </label>

        <label className="field">
          <span>Note for the way back (optional)</span>
          <textarea
            value={note}
            rows={2}
            maxLength={200}
            placeholder="e.g. Blue gate, turn left after the kiosk"
            onChange={(e) => setNote(e.target.value)}
          />
        </label>

        <div className="photo-field">
          {shownUrl ? (
            <>
              <img src={shownUrl} alt={`Photo of ${name || `stop ${label}`}`} />
              <div className="photo-field__actions">
                <button type="button" className="btn btn--sm" onClick={() => fileRef.current?.click()}>
                  Change
                </button>
                <button type="button" className="btn btn--sm btn--danger" onClick={removePhoto}>
                  Remove
                </button>
              </div>
            </>
          ) : (
            <button type="button" className="photo-field__add" onClick={() => fileRef.current?.click()}>
              <Icon name="camera" size={26} />
              Add a photo
              <small>So you recognise the place on the way back</small>
            </button>
          )}
          <input ref={fileRef} type="file" accept="image/*" hidden onChange={onPick} />
        </div>

        <div className="dialog__actions">
          <button type="button" className="btn btn--plain" onClick={onCancel} disabled={saving}>
            Cancel
          </button>
          <button type="submit" className="btn btn--primary" disabled={saving}>
            {saving ? 'Saving…' : saveLabel}
          </button>
        </div>
      </form>
    </div>
  );
}
