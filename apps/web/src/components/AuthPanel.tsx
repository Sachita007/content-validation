import type { FormEvent } from 'react';
import { useState } from 'react';
import type { LoginInput, SignupInput } from '../api/client';
import { Button } from './ui/Button';
import { Card } from './ui/Card';
import { Input } from './ui/Input';
import { cn } from '../lib/utils';

export type AuthPanelProps = {
  error: string | null;
  loading: boolean;
  onLogin(input: LoginInput): Promise<void>;
  onSignup(input: SignupInput): Promise<void>;
};

export function AuthPanel({ error, loading, onLogin, onSignup }: AuthPanelProps) {
  const [mode, setMode] = useState<'login' | 'signup'>('login');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    if (mode === 'signup') {
      await onSignup({ name, email, password });
      return;
    }

    await onLogin({ email, password });
  }

  return (
    <main className="grid min-h-screen items-center gap-10 p-6 lg:grid-cols-[1.1fr_minmax(20rem,28rem)] lg:gap-20 lg:p-20">
      <section className="max-w-4xl" aria-labelledby="auth-title">
        <p className="mb-3 font-mono text-xs font-bold uppercase tracking-[0.14em] text-signal">AI review bench</p>
        <h1 id="auth-title" className="max-w-[11ch] font-display text-5xl leading-[0.95] tracking-[-0.055em] sm:text-7xl lg:text-8xl">
          Validate images before they leave the room.
        </h1>
        <p className="mt-6 max-w-2xl text-lg text-ink/70">
          Upload media, track each processing pass, and inspect captions, labels, and safety flags from a single authenticated workspace.
        </p>
        <div className="relative mt-8 grid max-w-sm gap-1 overflow-hidden rounded-3xl border border-ink/10 bg-white/75 p-5 shadow-[0_24px_80px_rgb(16_24_32_/_10%)]">
          <span className="absolute inset-y-0 -left-1/3 w-1/3 animate-[scan_3.5s_ease-in-out_infinite] bg-gradient-to-r from-transparent via-signal/50 to-transparent" aria-hidden="true" />
          <span className="text-sm text-ink/60">SafeSearch trace</span>
          <strong className="text-3xl text-alert">LIKELY</strong>
          <span>violence / racy</span>
        </div>
      </section>

      <Card className="p-4" aria-label={mode === 'login' ? 'Sign in form' : 'Create account form'}>
        <div className="grid grid-cols-2 rounded-full bg-ink/5 p-1" role="tablist" aria-label="Authentication mode">
          <button className={cn('rounded-full px-4 py-3 text-sm text-ink/65', mode === 'login' && 'bg-ink text-white')} type="button" onClick={() => setMode('login')}>
            Sign in
          </button>
          <button className={cn('rounded-full px-4 py-3 text-sm text-ink/65', mode === 'signup' && 'bg-ink text-white')} type="button" onClick={() => setMode('signup')}>
            Create account
          </button>
        </div>

        <form className="grid gap-4 px-1 pt-5" onSubmit={submit}>
          {mode === 'signup' ? (
            <label className="grid gap-1.5 text-sm text-ink/70">
              Name
              <Input value={name} onChange={(event) => setName(event.target.value)} autoComplete="name" required />
            </label>
          ) : null}
          <label className="grid gap-1.5 text-sm text-ink/70">
            Email
            <Input value={email} onChange={(event) => setEmail(event.target.value)} type="email" autoComplete="email" required />
          </label>
          <label className="grid gap-1.5 text-sm text-ink/70">
            Password
            <Input
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              type="password"
              autoComplete={mode === 'signup' ? 'new-password' : 'current-password'}
              minLength={mode === 'signup' ? 8 : 1}
              required
            />
          </label>

          {error ? <p className="rounded-xl border border-alert/20 bg-alert/10 p-3 text-sm text-alert">{error}</p> : null}

          <Button disabled={loading} type="submit">
            {loading ? 'Working…' : mode === 'signup' ? 'Create account' : 'Sign in'}
          </Button>
        </form>
      </Card>
    </main>
  );
}
