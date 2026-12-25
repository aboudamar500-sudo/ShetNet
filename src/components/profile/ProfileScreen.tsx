import { useEffect, useState } from 'react'
import { Save, ShieldCheck, UserRound, LogOut } from 'lucide-react'
import { getSupabase } from '../../lib/supabase'
import './profile.css'

type Profile = {
  id: string
  username: string | null
  display_name: string
  avatar_url: string | null
  bio: string
  is_verified: boolean
}

type Props = {
  userId: string
  onSignOut?: () => void
}

const supabase = getSupabase()

export default function ProfileScreen({ userId, onSignOut }: Props) {
  const [profile, setProfile] = useState<Profile | null>(null)
  const [email, setEmail] = useState('')
  const [username, setUsername] = useState('')
  const [displayName, setDisplayName] = useState('')
  const [bio, setBio] = useState('')
  const [avatarUrl, setAvatarUrl] = useState('')
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [success, setSuccess] = useState('')

  useEffect(() => {
    async function loadProfile() {
      setLoading(true)
      setError('')

      const { data: userData } = await supabase.auth.getUser()
      setEmail(userData.user?.email || '')

      const { data, error } = await supabase
        .from('profiles')
        .select('id, username, display_name, avatar_url, bio, is_verified')
        .eq('id', userId)
        .single()

      if (error) {
        setError(error.message)
      } else {
        setProfile(data)
        setUsername(data.username || '')
        setDisplayName(data.display_name || '')
        setBio(data.bio || '')
        setAvatarUrl(data.avatar_url || '')
      }

      setLoading(false)
    }

    loadProfile()
  }, [userId])

  async function saveProfile(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setError('')
    setSuccess('')

    const cleanUsername = username.trim().toLowerCase()
    const cleanName = displayName.trim()

    if (!cleanName) {
      setError('Display name is required.')
      return
    }

    if (cleanUsername && !/^[a-z0-9_]{3,24}$/.test(cleanUsername)) {
      setError('Username must be 3–24 characters using letters, numbers, or underscores.')
      return
    }

    if (avatarUrl.trim()) {
      try {
        new URL(avatarUrl.trim())
      } catch {
        setError('Please enter a valid image URL.')
        return
      }
    }

    setSaving(true)

    const { data, error } = await supabase
      .from('profiles')
      .update({
        username: cleanUsername || null,
        display_name: cleanName,
        bio: bio.trim(),
        avatar_url: avatarUrl.trim() || null,
      })
      .eq('id', userId)
      .select('id, username, display_name, avatar_url, bio, is_verified')
      .single()

    if (error) {
      setError(
        error.code === '23505'
          ? 'This username is already taken.'
          : error.message
      )
    } else {
      setProfile(data)
      setSuccess('Your profile has been saved.')
    }

    setSaving(false)
  }

  if (loading) {
    return <section className="profile-screen"><p>Loading profile...</p></section>
  }

  if (!profile) {
    return (
      <section className="profile-screen">
        <h1>Profile</h1>
        <p className="profile-error">{error || 'Profile could not be loaded.'}</p>
      </section>
    )
  }

  return (
    <section className="profile-screen" dir="ltr">
      <div className="profile-heading">
        <div>
          <span className="profile-eyebrow">YOUR ACCOUNT</span>
          <h1>My Profile</h1>
          <p>Manage your personal information and how others see you.</p>
        </div>
        <div className="profile-heading-icon">
          <UserRound size={25} />
        </div>
      </div>

      <div className="profile-card">
        <div className="profile-summary">
          <div className="profile-avatar">
            {avatarUrl ? (
              <img src={avatarUrl} alt="Profile avatar" />
            ) : (
              <span>{displayName.charAt(0).toUpperCase() || 'S'}</span>
            )}
          </div>

          <div className="profile-summary-info">
            <strong>{displayName || 'Your Name'}</strong>
            <span>{username ? `@${username}` : 'Choose a username'}</span>

            {profile.is_verified && (
              <span className="profile-verified">
                <ShieldCheck size={15} />
                Verified account
              </span>
            )}
          </div>
        </div>

        <form onSubmit={saveProfile} className="profile-form">
          <label>
            Email address
            <input value={email} readOnly disabled />
          </label>

          <label>
            Display name
            <input
              value={displayName}
              onChange={event => setDisplayName(event.target.value)}
              maxLength={60}
              placeholder="Your name"
              required
            />
          </label>

          <label>
            Username
            <input
              value={username}
              onChange={event =>
                setUsername(event.target.value.replace(/\s/g, '').toLowerCase())
              }
              maxLength={24}
              placeholder="your_username"
            />
            <small>3–24 characters. Letters, numbers, and underscores.</small>
          </label>

          <label>
            Bio
            <textarea
              value={bio}
              onChange={event => setBio(event.target.value)}
              maxLength={160}
              rows={4}
              placeholder="Tell people a little about yourself..."
            />
            <small>{bio.length}/160</small>
          </label>

          <label>
            Profile image URL
            <input
              type="url"
              value={avatarUrl}
              onChange={event => setAvatarUrl(event.target.value)}
              placeholder="https://example.com/image.jpg"
            />
          </label>

          <div className="profile-status">
            <span>Verification status</span>
            <strong className={profile.is_verified ? 'is-verified' : ''}>
              {profile.is_verified ? 'Verified' : 'Not verified'}
            </strong>
          </div>

          {error && <p className="profile-error">{error}</p>}
          {success && <p className="profile-success">{success}</p>}

          <button className="profile-save" type="submit" disabled={saving}>
            <Save size={18} />
            {saving ? 'Saving...' : 'Save Changes'}
          </button>
          {onSignOut && (
            <button className="profile-signout" type="button" onClick={onSignOut}>
              <LogOut size={18} />
              Sign Out
            </button>
          )}
        </form>
      </div>
    </section>
  )
}
