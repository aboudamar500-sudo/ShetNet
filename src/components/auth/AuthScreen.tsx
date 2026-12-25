import { useState } from 'react'
import {
  Mail,
  LockKeyhole,
  UserRound,
  UserPlus,
  LogIn,
  ShieldCheck,
  ArrowLeft,
  Eye,
  EyeOff,
} from 'lucide-react'

type Mode = 'login' | 'signup' | 'forgot'

type Props = {
  onSignUp: (
    name: string,
    username: string,
    email: string,
    password: string
  ) => Promise<void>
  onSignIn: (email: string, password: string) => Promise<void>
  onResetPassword: (email: string) => Promise<void>
  loading?: boolean
  error?: string
}

export default function AuthScreen({
  onSignUp,
  onSignIn,
  onResetPassword,
  loading = false,
  error = '',
}: Props) {
  const [mode, setMode] = useState<Mode>('login')
  const [name, setName] = useState('')
  const [username, setUsername] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [message, setMessage] = useState('')
  const [localError, setLocalError] = useState('')

  const validEmail = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())
  const validUsername = /^[a-z0-9_]{3,24}$/.test(username.trim().toLowerCase())

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setLocalError('')
    setMessage('')

    if (!validEmail) {
      setLocalError('Please enter a valid email address.')
      return
    }

    try {
      if (mode === 'signup') {
        if (!name.trim()) {
          setLocalError('Please enter your display name.')
          return
        }

        if (!validUsername) {
          setLocalError('Username must be 3–24 characters using letters, numbers, or underscores.')
          return
        }

        if (password.length < 8) {
          setLocalError('Password must contain at least 8 characters.')
          return
        }

        if (password !== confirmPassword) {
          setLocalError('Passwords do not match.')
          return
        }

        await onSignUp(name.trim(), username.trim().toLowerCase(), email.trim(), password)
        setMessage('Account created. Check your email if confirmation is required.')
      } else if (mode === 'login') {
        if (!password) {
          setLocalError('Please enter your password.')
          return
        }

        await onSignIn(email.trim(), password)
      } else {
        await onResetPassword(email.trim())
        setMessage('If an account exists for this email, a password reset link will be sent.')
      }
    } catch {
      // The parent component displays authentication errors.
    }
  }

  function changeMode(nextMode: Mode) {
    setMode(nextMode)
    setMessage('')
    setLocalError('')
    setPassword('')
    setConfirmPassword('')
  }

  return (
    <main className="auth-screen" dir="ltr">
      <div className="auth-background-decoration" />

      <div className="auth-card">
        <div className="auth-content">
          <div className="auth-brand">
            <div className="brand-icon">S</div>
            <span>Shet Net</span>
          </div>

          <div className="auth-icon">
            {mode === 'signup' ? (
              <UserPlus size={30} />
            ) : mode === 'forgot' ? (
              <LockKeyhole size={30} />
            ) : (
              <LogIn size={30} />
            )}
          </div>

          <span className="auth-eyebrow">
            {mode === 'signup'
              ? 'JOIN SHET NET'
              : mode === 'forgot'
                ? 'ACCOUNT RECOVERY'
                : 'WELCOME BACK'}
          </span>

          <h1>
            {mode === 'signup'
              ? 'Create Your Account'
              : mode === 'forgot'
                ? 'Reset Your Password'
                : 'Welcome Back'}
          </h1>

          <p className="auth-description">
            {mode === 'signup'
              ? 'Create your account and start connecting with your community.'
              : mode === 'forgot'
                ? 'Enter your email address to receive a password reset link.'
                : 'Log in to continue to your digital community.'}
          </p>

          <form className="auth-form" onSubmit={handleSubmit}>
            {mode === 'signup' && (
              <>
                <label htmlFor="display-name">Display name</label>
                <div className="email-input">
                  <UserRound size={19} />
                  <input
                    id="display-name"
                    value={name}
                    onChange={event => setName(event.target.value)}
                    placeholder="Your name"
                    autoComplete="name"
                    maxLength={60}
                    required
                  />
                </div>

                <label htmlFor="username">Username</label>
                <div className="email-input">
                  <UserRound size={19} />
                  <input
                    id="username"
                    value={username}
                    onChange={event =>
                      setUsername(event.target.value.replace(/\s/g, '').toLowerCase())
                    }
                    placeholder="your_username"
                    autoComplete="username"
                    maxLength={24}
                    required
                  />
                </div>
              </>
            )}

            <label htmlFor="auth-email">Email address</label>
            <div className="email-input">
              <Mail size={19} />
              <input
                id="auth-email"
                type="email"
                value={email}
                onChange={event => setEmail(event.target.value)}
                placeholder="example@email.com"
                autoComplete="email"
                required
              />
            </div>
            {mode !== 'forgot' && (
              <>
                <label htmlFor="auth-password">Password</label>
                <div className="email-input">
                  <LockKeyhole size={19} />
                  <input
                    id="auth-password"
                    type={showPassword ? 'text' : 'password'}
                    value={password}
                    onChange={event => setPassword(event.target.value)}
                    placeholder="Enter your password"
                    autoComplete={mode === 'signup' ? 'new-password' : 'current-password'}
                    required
                  />
                  <button
                    type="button"
                    className="auth-password-toggle"
                    onClick={() => setShowPassword(!showPassword)}
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                  >
                    {showPassword ? <EyeOff size={18} /> : <Eye size={18} />}
                  </button>
                </div>
              </>
            )}

            {mode === 'signup' && (
              <>
                <label htmlFor="confirm-password">Confirm password</label>
                <div className="email-input">
                  <LockKeyhole size={19} />
                  <input
                    id="confirm-password"
                    type={showPassword ? 'text' : 'password'}
                    value={confirmPassword}
                    onChange={event => setConfirmPassword(event.target.value)}
                    placeholder="Enter your password again"
                    autoComplete="new-password"
                    required
                  />
                </div>
              </>
            )}
            {mode === 'login' && (
              <button
                type="button"
                className="auth-text-button auth-forgot"
                onClick={() => changeMode('forgot')}
              >
                Forgot password?
              </button>
            )}

            {(localError || error) && (
              <p className="auth-error">{localError || error}</p>
            )}

            {message && <p className="auth-success-message">{message}</p>}

            <button
              className="auth-primary-button"
              type="submit"
              disabled={loading || !validEmail}
            >
              {loading
                ? 'Please wait...'
                : mode === 'signup'
                  ? 'Create Account'
                  : mode === 'forgot'
                    ? 'Send Reset Link'
                    : 'Log In'}
              <ArrowLeft size={19} />
            </button>
          </form>
          {mode !== 'forgot' && (
            <div className="auth-switch">
              {mode === 'login' ? (
                <>
                  Don't have an account?
                  <button type="button" onClick={() => changeMode('signup')}>
                    Create Account
                  </button>
                </>
              ) : (
                <>
                  Already have an account?
                  <button type="button" onClick={() => changeMode('login')}>
                    Log In
                  </button>
                </>
              )}
            </div>
          )}

          {mode === 'forgot' && (
            <button
              type="button"
              className="auth-text-button auth-back-button"
              onClick={() => changeMode('login')}
            >
              <ArrowLeft size={16} />
              Back to Log In
            </button>
          )}

          <div className="auth-security">
            <ShieldCheck size={18} />
            <span>Your account is protected by secure authentication.</span>
          </div>
        </div>
      </div>

      <footer className="auth-page-footer">
        © {new Date().getFullYear()} Shet Net
      </footer>
    </main>
  )
}
