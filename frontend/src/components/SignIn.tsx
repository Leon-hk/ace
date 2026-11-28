import { useState, type FormEvent } from 'react';
import { api, errorMessage, post, type Account } from '../lib/studyApi';

export function SignIn({ onAccount }: { onAccount: (account: Account) => void }) {
  const [register, setRegister] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    setPending(true);
    setError('');
    try {
      onAccount(await api<Account>(register ? '/auth/register' : '/auth/login', post({
        username: data.get('username'), password: data.get('password'),
      })));
    } catch (error) {
      setError(errorMessage(error));
    } finally {
      setPending(false);
    }
  }

  return (
    <main className="mx-auto max-w-md px-5 py-12">
      <section className="rounded-3xl border border-module-line bg-module-panel p-6">
        <h1 className="text-2xl font-black text-module-ink">{register ? 'Create an ACE account' : 'Sign in to ACE'}</h1>
        <p className="mt-2 text-sm text-module-muted">Access your courses and saved scores on any device.</p>
        <form onSubmit={submit} className="mt-5 space-y-4">
          <label className="block text-sm font-bold">Username
            <input name="username" autoComplete="username" minLength={3} maxLength={32} required
              className="mt-1 block w-full rounded-xl border border-module-line bg-module-panel px-3 py-2" />
          </label>
          <label className="block text-sm font-bold">Password
            <input type="password" name="password" autoComplete={register ? 'new-password' : 'current-password'}
              minLength={12} maxLength={128} required className="mt-1 block w-full rounded-xl border border-module-line bg-module-panel px-3 py-2" />
          </label>
          {register && <p className="text-xs text-module-muted">Use at least 12 characters for your password.</p>}
          {error && <p role="alert" className="text-sm font-semibold text-danger">{error}</p>}
          <button disabled={pending} className="w-full rounded-xl bg-module px-4 py-2.5 text-sm font-bold text-white disabled:opacity-50">
            {register ? 'Create account' : 'Sign in'}
          </button>
        </form>
        <button type="button" disabled={pending} onClick={() => { setRegister(!register); setError(''); }}
          className="mt-4 text-sm font-bold text-module-strong underline">
          {register ? 'Already have an account? Sign in' : 'New to ACE? Create an account'}
        </button>
      </section>
    </main>
  );
}
