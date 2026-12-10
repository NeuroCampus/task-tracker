import { useEffect, useMemo, useState } from 'react'
import { supabase } from './supabaseClient'
import { makeStorage } from './db'
import TaskManager from './TaskManager'
import { LogOut, Loader2, CheckCircle2 } from 'lucide-react'

const accent = 'linear-gradient(135deg, #6366f1 0%, #8b5cf6 100%)'

// ---------------------------------------------------------------------------
// Auth gate: shows an auth screen until there is a session, then mounts the
// TaskManager with window.storage wired to the signed-in user.
// ---------------------------------------------------------------------------
export default function App() {
  const [session, setSession] = useState(null)
  const [loading, setLoading] = useState(true)
  // When Supabase sends a recovery link the user lands back here with a
  // PASSWORD_RECOVERY event; we show the "set a new password" screen then.
  const [recovery, setRecovery] = useState(false)

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => {
      setSession(data.session)
      setLoading(false)
    })

    const { data: sub } = supabase.auth.onAuthStateChange((event, sess) => {
      if (event === 'PASSWORD_RECOVERY') setRecovery(true)
      setSession(sess)
    })
    return () => sub.subscription.unsubscribe()
  }, [])

  if (loading) {
    return (
      <Centered>
        <Loader2 size={28} className="ptm-spin" />
      </Centered>
    )
  }

  if (recovery) {
    return <ResetPasswordScreen onDone={() => setRecovery(false)} />
  }

  if (!session) {
    return <AuthScreen />
  }

  return <Authed session={session} />
}

// Sets window.storage for the signed-in user, then mounts TaskManager. The
// `key` forces a clean remount if the user changes.
function Authed({ session }) {
  const user = session.user
  const storage = useMemo(() => makeStorage(user.id), [user.id])

  // Set synchronously during render. React runs child effects before parent
  // effects, so TaskManager's mount effect would otherwise see no storage.
  if (window.storage !== storage) window.storage = storage

  return (
    <div style={{ minHeight: '100vh' }}>
      <TaskManager
        key={user.id}
        storage={storage}
        userEmail={user.email}
        onSignOut={() => supabase.auth.signOut()}
      />
    </div>
  )
}

function SignOutBar({ email }) {
  return (
    <div
      style={{
        position: 'sticky',
        top: 0,
        zIndex: 50,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'flex-end',
        gap: 12,
        padding: '8px 16px',
        fontSize: 13,
        background: 'rgba(127,127,127,0.08)',
        backdropFilter: 'blur(8px)',
        borderBottom: '1px solid rgba(127,127,127,0.15)',
      }}
    >
      <span style={{ opacity: 0.7 }}>{email}</span>
      <button
        onClick={() => supabase.auth.signOut()}
        style={{
          display: 'inline-flex',
          alignItems: 'center',
          gap: 6,
          padding: '6px 12px',
          borderRadius: 8,
          border: '1px solid rgba(127,127,127,0.25)',
          background: 'transparent',
          color: 'inherit',
          cursor: 'pointer',
        }}
      >
        <LogOut size={14} /> Sign out
      </button>
    </div>
  )
}

// ---------------------------------------------------------------------------
// Sign in / sign up / forgot password
// ---------------------------------------------------------------------------
function AuthScreen() {
  const [mode, setMode] = useState('signin') // 'signin' | 'signup' | 'forgot'
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')

  async function submit(e) {
    e.preventDefault()
    setError('')
    setNotice('')
    setBusy(true)
    try {
      if (mode === 'signin') {
        const { error } = await supabase.auth.signInWithPassword({
          email,
          password,
        })
        if (error) throw error
      } else if (mode === 'signup') {
        const { error } = await supabase.auth.signUp({ email, password })
        if (error) throw error
        setNotice(
          'Account created. If email confirmation is on, check your inbox; ' +
            'otherwise sign in now.'
        )
        setMode('signin')
      } else if (mode === 'forgot') {
        const { error } = await supabase.auth.resetPasswordForEmail(email, {
          redirectTo: window.location.origin,
        })
        if (error) throw error
        setNotice('Password reset link sent. Check your email.')
      }
    } catch (err) {
      setError(err.message || String(err))
    } finally {
      setBusy(false)
    }
  }

  return (
    <div
      style={{
        minHeight: '100vh',
        position: 'relative',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: '32px 20px',
        backgroundColor: '#f6f8fc',
        backgroundImage: `linear-gradient(135deg, rgba(246,248,252,0.88) 0%, rgba(238,242,250,0.76) 50%, rgba(246,248,252,0.86) 100%), url('/amc-campus-bg.webp'), url('/amc-campus-bg.jpg')`,
        backgroundSize: 'cover',
        backgroundPosition: 'center bottom',
        backgroundRepeat: 'no-repeat',
        color: '#0f172a',
        fontFamily:
          "-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif",
      }}
    >
      <style>{`@media (max-width: 768px) { .amc-login-info { display: none !important; } }`}</style>
      <div
        style={{
          width: '100%',
          maxWidth: 1000,
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(300px, 1fr))',
          gap: 36,
          alignItems: 'center',
        }}
      >
        {/* Left side info (hidden on mobile) */}
        <div className="amc-login-info" style={{ padding: '8px 4px' }}>
          <div
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 8,
              padding: '6px 12px',
              borderRadius: 999,
              background: 'rgba(30, 34, 170, 0.08)',
              color: '#1e22aa',
              fontSize: 12,
              fontWeight: 700,
              letterSpacing: 0.4,
              marginBottom: 16,
            }}
          >
            AMC INSTITUTIONS · NAAC A+ | NBA ACCREDITED
          </div>
          <h1
            style={{
              margin: '0 0 12px',
              fontSize: 'clamp(28px, 4vw, 40px)',
              lineHeight: 1.15,
              letterSpacing: -0.8,
              color: '#0f172a',
            }}
          >
            Daily Task{' '}
            <span style={{ color: '#1e22aa' }}>Tracker</span>
          </h1>
          <p
            style={{
              margin: '0 0 22px',
              fontSize: 15.5,
              lineHeight: 1.6,
              color: '#475569',
              maxWidth: 440,
            }}
          >
            Organize your daily activities, track deadlines with smart alerts,
            manage Kanban boards, and export formatted Excel reports — all synced
            in real time.
          </p>
          <div
            style={{
              display: 'grid',
              gap: 10,
              fontSize: 13.5,
              color: '#334155',
            }}
          >
            <div>• Kanban Board, List &amp; Table views</div>
            <div>• Approaching &amp; overdue deadline alerts</div>
            <div>• Date-wise filtering &amp; styled Excel export</div>
          </div>
        </div>

        {/* Right side transparent glassmorphic login card with AMC logo */}
        <form
          onSubmit={submit}
          style={{
            width: '100%',
            maxWidth: 420,
            justifySelf: 'center',
            padding: '28px 26px',
            borderRadius: 18,
            background: 'rgba(255, 255, 255, 0.72)',
            backdropFilter: 'blur(18px)',
            WebkitBackdropFilter: 'blur(18px)',
            border: '1px solid rgba(255, 255, 255, 0.85)',
            boxShadow: '0 20px 50px rgba(15, 23, 42, 0.10)',
            color: '#0f172a',
          }}
        >
          <div style={{ textAlign: 'center', marginBottom: 18 }}>
            <img
              src="/amc-institutions-logo.jpg"
              alt="AMC Institutions Logo"
              style={{
                maxWidth: 210,
                width: '100%',
                height: 'auto',
                objectFit: 'contain',
                borderRadius: 8,
                marginBottom: 14,
              }}
            />
            <h2 style={{ margin: 0, fontSize: 20, fontWeight: 700, color: '#0f172a' }}>
              {mode === 'signup'
                ? 'Create account'
                : mode === 'forgot'
                  ? 'Reset password'
                  : 'Sign in to continue'}
            </h2>
            <p style={{ margin: '4px 0 0', color: '#64748b', fontSize: 13 }}>
              AMC Daily Task Tracker
            </p>
          </div>

          <label style={{ ...labelStyle, color: '#334155' }}>Email</label>
          <input
            type="email"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="you@amceducation.in"
            style={{
              ...inputStyle,
              background: 'rgba(255,255,255,0.85)',
              border: '1px solid rgba(15,23,42,0.14)',
              color: '#0f172a',
            }}
            autoComplete="email"
          />

          {mode !== 'forgot' && (
            <>
              <label style={{ ...labelStyle, color: '#334155' }}>Password</label>
              <input
                type="password"
                required
                minLength={6}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••••••"
                style={{
                  ...inputStyle,
                  background: 'rgba(255,255,255,0.85)',
                  border: '1px solid rgba(15,23,42,0.14)',
                  color: '#0f172a',
                }}
                autoComplete={
                  mode === 'signup' ? 'new-password' : 'current-password'
                }
              />
            </>
          )}

          {error && <div style={errBox}>{error}</div>}
          {notice && <div style={noticeBox}>{notice}</div>}

          <button
            type="submit"
            disabled={busy}
            style={{
              ...primaryBtn,
              background: '#1e22aa',
              boxShadow: '0 8px 20px rgba(30, 34, 170, 0.24)',
            }}
          >
          {busy ? (
            <Loader2 size={16} className="ptm-spin" />
          ) : mode === 'signup' ? (
            'Sign up'
          ) : mode === 'forgot' ? (
            'Send reset link'
          ) : (
            'Sign in'
          )}
        </button>

        <div
          style={{
            marginTop: 14,
            fontSize: 13,
            display: 'flex',
            flexDirection: 'column',
            gap: 8,
            alignItems: 'center',
          }}
        >
          {mode === 'signin' && (
            <>
              <button type="button" style={linkBtn} onClick={() => switchTo('forgot')}>
                Forgot password?
              </button>
              <span style={{ opacity: 0.6 }}>
                No account?{' '}
                <button type="button" style={linkBtn} onClick={() => switchTo('signup')}>
                  Sign up
                </button>
              </span>
            </>
          )}
          {mode === 'signup' && (
            <span style={{ opacity: 0.6 }}>
              Already have one?{' '}
              <button type="button" style={linkBtn} onClick={() => switchTo('signin')}>
                Sign in
              </button>
            </span>
          )}
          {mode === 'forgot' && (
            <button type="button" style={linkBtn} onClick={() => switchTo('signin')}>
              Back to sign in
            </button>
          )}
        </div>
      </form>
      </div>
    </div>
  )

  function switchTo(next) {
    setError('')
    setNotice('')
    setMode(next)
  }
}

// Shown after the user follows a recovery email link.
function ResetPasswordScreen({ onDone }) {
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [done, setDone] = useState(false)

  async function submit(e) {
    e.preventDefault()
    setError('')
    setBusy(true)
    try {
      const { error } = await supabase.auth.updateUser({ password })
      if (error) throw error
      setDone(true)
    } catch (err) {
      setError(err.message || String(err))
    } finally {
      setBusy(false)
    }
  }

  return (
    <Centered>
      <form onSubmit={submit} style={cardStyle}>
        <h1 style={{ margin: '0 0 6px', fontSize: 22 }}>Set a new password</h1>
        <p style={{ margin: '0 0 18px', opacity: 0.6, fontSize: 13 }}>
          Enter a new password for your account.
        </p>

        {done ? (
          <>
            <div style={noticeBox}>Password updated. You're all set.</div>
            <button type="button" style={primaryBtn} onClick={onDone}>
              Continue
            </button>
          </>
        ) : (
          <>
            <label style={labelStyle}>New password</label>
            <input
              type="password"
              required
              minLength={6}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="••••••••"
              style={inputStyle}
              autoComplete="new-password"
            />
            {error && <div style={errBox}>{error}</div>}
            <button type="submit" disabled={busy} style={primaryBtn}>
              {busy ? <Loader2 size={16} className="ptm-spin" /> : 'Update password'}
            </button>
          </>
        )}
      </form>
    </Centered>
  )
}

// ---------------------------------------------------------------------------
// Shared bits for the auth screens
// ---------------------------------------------------------------------------
function Centered({ children }) {
  return (
    <div
      style={{
        minHeight: '100vh',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: 20,
        background:
          'radial-gradient(1200px 600px at 50% -10%, rgba(99,102,241,0.18), transparent), #0b0b12',
        color: '#e7e7ef',
      }}
    >
      <style>{`
        .ptm-spin { animation: ptm-spin 0.8s linear infinite; }
        @keyframes ptm-spin { to { transform: rotate(360deg); } }
      `}</style>
      {children}
    </div>
  )
}

const cardStyle = {
  width: '100%',
  maxWidth: 380,
  background: 'rgba(255,255,255,0.04)',
  border: '1px solid rgba(255,255,255,0.08)',
  borderRadius: 18,
  padding: 28,
  boxShadow: '0 20px 60px rgba(0,0,0,0.4)',
}
const labelStyle = {
  display: 'block',
  fontSize: 12,
  opacity: 0.6,
  margin: '12px 0 6px',
}
const inputStyle = {
  width: '100%',
  padding: '11px 12px',
  borderRadius: 10,
  border: '1px solid rgba(255,255,255,0.12)',
  background: 'rgba(255,255,255,0.05)',
  color: 'inherit',
  fontSize: 14,
  outline: 'none',
}
const primaryBtn = {
  width: '100%',
  marginTop: 18,
  padding: '11px 12px',
  borderRadius: 10,
  border: 'none',
  background: accent,
  color: '#fff',
  fontSize: 14,
  fontWeight: 600,
  cursor: 'pointer',
  display: 'inline-flex',
  alignItems: 'center',
  justifyContent: 'center',
  minHeight: 42,
}
const linkBtn = {
  background: 'none',
  border: 'none',
  color: '#a5b4fc',
  cursor: 'pointer',
  padding: 0,
  fontSize: 13,
  textDecoration: 'underline',
}
const errBox = {
  marginTop: 14,
  padding: '9px 11px',
  borderRadius: 9,
  fontSize: 13,
  background: 'rgba(239,68,68,0.12)',
  border: '1px solid rgba(239,68,68,0.3)',
  color: '#fca5a5',
}
const noticeBox = {
  marginTop: 14,
  padding: '9px 11px',
  borderRadius: 9,
  fontSize: 13,
  background: 'rgba(34,197,94,0.12)',
  border: '1px solid rgba(34,197,94,0.3)',
  color: '#86efac',
}
