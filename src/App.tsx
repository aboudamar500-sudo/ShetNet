import { useEffect, useState } from 'react'
import type { Session } from '@supabase/supabase-js'
import AuthScreen from './components/auth/AuthScreen'
import OTPScreen from './components/auth/OTPScreen'
import HomeScreen from './components/home/HomeScreen'
import { getSupabase } from './lib/supabase'

const supabase = getSupabase()

export default function App() {
  const [session, setSession] = useState<Session | null>(null)
  const [checkingSession, setCheckingSession] = useState(true)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [pendingEmail, setPendingEmail] = useState('')

  useEffect(() => {
    supabase.auth.getSession().then(({ data, error }) => {
      if (error) setError(error.message)
      setSession(data.session)
      setCheckingSession(false)
    })

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, session) => {
      setSession(session)
    })

    return () => subscription.unsubscribe()
  }, [])

  async function signUp(
    name: string,
    username: string,
    email: string,
    password: string
  ) {
    setLoading(true)
    setError('')

    try {
      const { error } = await supabase.auth.signUp({
        email,
        password,
        options: {
          data: {
            display_name: name,
            username,
          },
        },
      })

      if (error) throw error

      setPendingEmail(email.trim())
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to create your account.')
      throw err
    } finally {
      setLoading(false)
    }
  }

  async function verifySignupCode(code: string) {
    setLoading(true)
    setError('')

    try {
      const { error } = await supabase.auth.verifyOtp({
        email: pendingEmail,
        token: code,
        type: 'signup',
      })

      if (error) throw error
      setPendingEmail('')
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Invalid verification code.')
    } finally {
      setLoading(false)
    }
  }

  async function resendSignupCode() {
    setLoading(true)
    setError('')

    try {
      const { error } = await supabase.auth.resend({
        type: 'signup',
        email: pendingEmail,
      })

      if (error) throw error
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to resend verification code.')
    } finally {
      setLoading(false)
    }
  }

  async function signIn(email: string, password: string) {
    setLoading(true)
    setError('')

    try {
      const { error } = await supabase.auth.signInWithPassword({
        email,
        password,
      })

      if (error) throw error
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to log in.')
      throw err
    } finally {
      setLoading(false)
    }
  }

  async function resetPassword(email: string) {
    setLoading(true)
    setError('')

    try {
      const { error } = await supabase.auth.resetPasswordForEmail(email)

      if (error) throw error
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to send the reset link.')
      throw err
    } finally {
      setLoading(false)
    }
  }

  async function signOut() {
    const { error } = await supabase.auth.signOut()

    if (error) {
      setError(error.message)
    }
  }

  if (checkingSession) {
    return (
      <div className="app-loading" dir="rtl">
        Preparing Shet Net...
      </div>
    )
  }

  if (pendingEmail) {
    return (
      <main className="auth-screen">
        <div className="auth-card">
          <OTPScreen
            email={pendingEmail}
            onVerify={verifySignupCode}
            onResend={resendSignupCode}
            loading={loading}
            error={error}
          />
        </div>
      </main>
    )
  }

  if (session) {
    return <HomeScreen onSignOut={signOut} userId={session.user.id} />
  }

  return (
    <AuthScreen
      onSignUp={signUp}
      onSignIn={signIn}
      onResetPassword={resetPassword}
      loading={loading}
      error={error}
    />
  )
}
