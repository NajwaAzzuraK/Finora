import { useEffect, useState } from 'react'
import type { FormEvent, ReactNode } from 'react'
import { MARKET_API } from './marketApi'

type Phase = 'checking' | 'local' | 'platform' | 'login' | 'signed-in' | 'error'
type AuthStatus = { authEnabled?: boolean; platformAuth?: string }

export default function AuthGate({ children }: { children: ReactNode }) {
  const [phase, setPhase] = useState<Phase>('checking')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [account, setAccount] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const api = `${MARKET_API}/api`

  async function checkSession() {
    setPhase('checking'); setError('')
    try {
      const statusResponse = await fetch(`${api}/auth/status`, { cache: 'no-store' })
      if (!statusResponse.ok) throw new Error('Private account service could not be checked.')
      const status = await statusResponse.json() as AuthStatus
      if (status.platformAuth === 'vercel') { setPhase('platform'); return }
      if (status.authEnabled === false) { setPhase('local'); return }
      if (status.authEnabled !== true) throw new Error('Invalid account status.')
      const me = await fetch(`${api}/auth/me`, { credentials: 'include', cache: 'no-store' })
      if (me.ok) {
        const data = await me.json() as { email?: string }
        setAccount(data.email ?? 'Private account'); setPhase('signed-in')
      } else if (me.status === 401) {
        setPhase('login')
      } else {
        throw new Error('Private session could not be verified.')
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not connect to the account service.')
      setPhase('error')
    }
  }

  useEffect(() => { void checkSession() }, [])

  useEffect(() => {
    if (phase !== 'signed-in') return
    const timer = window.setInterval(async () => {
      try {
        const response = await fetch(`${api}/auth/me`, { credentials: 'include', cache: 'no-store' })
        if (response.status === 401) { setAccount(''); setPhase('login'); setError('Your private session expired. Sign in again.'); }
        else if (!response.ok) { setError('Session verification is temporarily unavailable.'); }
      } catch { setError('Session verification is temporarily unavailable.'); }
    }, 5 * 60 * 1000)
    return () => window.clearInterval(timer)
  }, [phase])

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault(); setBusy(true); setError('')
    try {
      const response = await fetch(`${api}/auth/login`, {
        method: 'POST', credentials: 'include', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, password })
      })
      const data = await response.json().catch(() => ({})) as { detail?: string; email?: string }
      if (!response.ok) throw new Error(data.detail ?? 'Sign in failed.')
      setAccount(data.email ?? email); setPassword(''); setPhase('signed-in')
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Sign in failed.')
    } finally { setBusy(false) }
  }

  async function signOut() {
    setBusy(true); setError('')
    try {
      const response = await fetch(`${api}/auth/logout`, { method: 'POST', credentials: 'include' })
      if (!response.ok) throw new Error('The server could not end this session. Check your connection and try again.')
      setPassword(''); setAccount(''); setBusy(false); setPhase('login')
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Sign out failed.')
      setBusy(false); setPhase('error')
    }
  }

  if (phase === 'checking') return <div className="auth-screen"><section className="auth-card"><div className="auth-brand">finora<span>.</span></div><p className="muted">Checking private workspace…</p></section></div>
  if (phase === 'local') return <>{children}</>
  if (phase === 'platform') return <><div className="auth-session-strip"><span><strong>Vercel workspace</strong> · Access managed by Vercel Authentication. Use a private browser profile and sign out of Vercel on shared devices.</span></div>{children}</>
  if (phase === 'error') return <div className="auth-screen"><section className="auth-card"><div className="auth-brand">finora<span>.</span></div><h1>Workspace unavailable</h1><p className="muted">Finora could not verify the account service. Access is blocked rather than bypassing sign-in.</p><p className="warning" role="alert">{error}</p><button className="primary" onClick={() => void checkSession()}>Try again</button></section></div>
  if (phase === 'login') return <div className="auth-screen"><section className="auth-card"><div className="auth-brand">finora<span>.</span></div><div className="eyebrow">PRIVATE FINANCIAL WORKSPACE</div><h1>Welcome back</h1><p className="muted">Sign in to access your private Finora workspace.</p>{error && <p className="warning" role="alert">{error}</p>}<form onSubmit={submit} className="auth-form"><label>Email address<input type="email" autoComplete="username" required maxLength={254} value={email} onChange={e => setEmail(e.target.value)} placeholder="you@example.com"/></label><label>Password<input type="password" autoComplete="current-password" required maxLength={256} value={password} onChange={e => setPassword(e.target.value)} placeholder="Your password"/></label><button className="primary" type="submit" disabled={busy || !email.trim() || !password}>{busy ? 'Signing in…' : 'Sign in securely'}</button></form><div className="auth-footnote"><span>🔒</span> Private access · No public registration</div></section></div>
  return <><div className="auth-session-strip"><span><strong>Private account</strong> · {account}{error && <small role="status"> · {error}</small>}</span><button type="button" className="secondary" disabled={busy} onClick={() => void signOut()}>Sign out</button></div>{children}</>
}
