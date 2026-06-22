import type { ChangeEvent, FormEvent } from 'react';
import { useRef, useState } from 'react';
import { UploadCloud } from 'lucide-react';
import { MAX_UPLOAD_BYTES } from '@media/shared';
import { Button } from './ui/Button';
import { Card } from './ui/Card';

export type UploadPanelProps = {
  loading: boolean;
  error: string | null;
  onUpload(file: File): Promise<void>;
};

export function UploadPanel({ loading, error, onUpload }: UploadPanelProps) {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [file, setFile] = useState<File | null>(null);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    if (!file) {
      return;
    }

    await onUpload(file);
    setFile(null);
    if (inputRef.current) {
      inputRef.current.value = '';
    }
  }

  function chooseFile(event: ChangeEvent<HTMLInputElement>) {
    setFile(event.target.files?.[0] ?? null);
  }

  return (
    <Card aria-labelledby="upload-title">
      <div className="mb-4">
        <p className="mb-2 font-mono text-xs font-bold uppercase tracking-[0.14em] text-signal">Intake</p>
        <h2 id="upload-title" className="font-display text-3xl leading-none tracking-[-0.055em]">Upload evidence</h2>
        <p className="mt-2 text-sm text-ink/60">PNG, JPEG, or WebP. Maximum {formatBytes(MAX_UPLOAD_BYTES)}.</p>
      </div>

      <form className="grid gap-4 rounded-2xl border border-dashed border-signal/45 p-4" onSubmit={submit}>
        <input ref={inputRef} onChange={chooseFile} className="rounded-xl border border-ink/15 bg-white p-3" type="file" accept="image/png,image/jpeg,image/webp" />
        <div className="flex gap-3">
          <UploadCloud className="mt-1 size-5 text-signal" aria-hidden="true" />
          <div className="grid gap-1">
            <strong>{file ? file.name : 'Choose an image for AI review'}</strong>
            <span className="text-sm text-ink/60">{file ? `${file.type || 'unknown type'} · ${formatBytes(file.size)}` : 'The API validates bytes, MIME type, and extension.'}</span>
          </div>
        </div>
        <Button disabled={!file || loading} type="submit">
          {loading ? 'Uploading…' : 'Upload and queue'}
        </Button>
      </form>

      {error ? <p className="mt-4 rounded-xl border border-alert/20 bg-alert/10 p-3 text-sm text-alert">{error}</p> : null}
    </Card>
  );
}

function formatBytes(value: number): string {
  if (value < 1024) {
    return `${value} B`;
  }

  if (value < 1024 * 1024) {
    return `${(value / 1024).toFixed(1)} KB`;
  }

  return `${(value / 1024 / 1024).toFixed(1)} MB`;
}
