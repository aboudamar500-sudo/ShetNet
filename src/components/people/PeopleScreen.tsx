import { useEffect, useState } from 'react'
import { Search, ShieldCheck, UserRound, Users } from 'lucide-react'
import { getSupabase } from '../../lib/supabase'
import './people.css'

export type Profile = {
  id: string
  username: string | null
  display_name: string
  avatar_url: string | null
  is_verified: boolean
}

type Props = {
  userId: string
  onOpenConversation: (profile: Profile) => void
}

const supabase = getSupabase()

export default function PeopleScreen({ userId, onOpenConversation }: Props) {
  const [query, setQuery] = useState('')
  const [profiles, setProfiles] = useState<Profile[]>([])
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    const term = query.trim()

    if (term.length < 2) {
      setProfiles([])
      setError('')
      setLoading(false)
      return
    }

    let cancelled = false

    const timer = setTimeout(async () => {
      setLoading(true)
      setError('')

      try {
        const [usernameResult, nameResult] = await Promise.all([
          supabase
            .from('profiles')
            .select('id, username, display_name, avatar_url, is_verified')
            .ilike('username', `%${term}%`)
            .neq('id', userId)
            .limit(20),

          supabase
            .from('profiles')
            .select('id, username, display_name, avatar_url, is_verified')
            .ilike('display_name', `%${term}%`)
            .neq('id', userId)
            .limit(20),
        ])

        if (usernameResult.error) throw usernameResult.error
        if (nameResult.error) throw nameResult.error

        const uniqueProfiles = new Map<string, Profile>()

        for (const profile of [
          ...(usernameResult.data || []),
          ...(nameResult.data || []),
        ]) {
          uniqueProfiles.set(profile.id, profile)
        }

        if (!cancelled) {
          setProfiles(Array.from(uniqueProfiles.values()))
        }
      } catch (err) {
        if (!cancelled) {
          setProfiles([])
          setError(
            err instanceof Error
              ? err.message
              : 'Unable to search for people.'
          )
        }
      } finally {
        if (!cancelled) setLoading(false)
      }
    }, 350)

    return () => {
      cancelled = true
      clearTimeout(timer)
    }
  }, [query, userId])

  return (
    <section className="people-screen" dir="ltr">
      <div className="people-heading">
        <div>
          <span className="people-eyebrow">YOUR COMMUNITY</span>
          <h1>Find People</h1>
          <p>Discover people and connect with them on Shet Net.</p>
        </div>

        <div className="people-heading-icon">
          <Users size={25} />
        </div>
      </div>

      <div className="people-search">
        <Search size={20} />
        <input
          type="search"
          value={query}
          onChange={event => setQuery(event.target.value)}
          placeholder="Search by name or username..."
          aria-label="Search people"
        />
      </div>

      <div className="people-results-heading">
        <h2>People</h2>
        <span>{profiles.length} results</span>
      </div>

      {query.trim().length < 2 ? (
        <div className="people-empty">
          <Search size={30} />
          <strong>Find someone on Shet Net</strong>
          <p>Enter at least 2 characters to start searching.</p>
        </div>
      ) : loading ? (
        <div className="people-empty">
          <p>Searching...</p>
        </div>
      ) : error ? (
        <div className="people-error">{error}</div>
      ) : profiles.length === 0 ? (
        <div className="people-empty">
          <Users size={30} />
          <strong>No people found</strong>
          <p>Try another name or username.</p>
        </div>
      ) : (
        <div className="people-list">
          {profiles.map(profile => (
            <button type="button" className="people-card" key={profile.id} onClick={() => onOpenConversation(profile)}>
              <div className="people-avatar">
                {profile.avatar_url ? (
                  <img
                    src={profile.avatar_url}
                    alt=""
                  />
                ) : (
                  <UserRound size={25} />
                )}
              </div>

              <div className="people-info">
                <strong>
                  {profile.display_name}
                  {profile.is_verified && (
                    <ShieldCheck
                      className="people-verified"
                      size={16}
                    />
                  )}
                </strong>

                <span>
                  {profile.username
                    ? `@${profile.username}`
                    : 'Shet Net user'}
                </span>
              </div>
            </button>
          ))}
        </div>
      )}
    </section>
  )
}
