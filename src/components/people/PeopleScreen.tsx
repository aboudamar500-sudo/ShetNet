import { useCallback, useEffect, useState } from 'react'
import {
  Search, ShieldCheck, UserRound, Users,
  UserPlus, UserMinus, Check, X, Clock,
} from 'lucide-react'
import { getSupabase } from '../../lib/supabase'
import './people.css'

export type Profile = {
  id: string
  username: string | null
  display_name: string
  avatar_url: string | null
  is_verified: boolean
}

type Friendship = {
  user_low_id: string
  user_high_id: string
  requested_by: string
  status: 'pending' | 'accepted'
}

type Props = {
  userId: string
  onOpenConversation: (profile: Profile) => void
}

const supabase = getSupabase()

export default function PeopleScreen({ userId, onOpenConversation }: Props) {
  const [query, setQuery] = useState('')
  const [profiles, setProfiles] = useState<Profile[]>([])
  const [friendships, setFriendships] = useState<Friendship[]>([])
  const [relationProfiles, setRelationProfiles] = useState<Profile[]>([])
  const [loading, setLoading] = useState(false)
  const [relationsLoading, setRelationsLoading] = useState(true)
  const [busyId, setBusyId] = useState('')
  const [error, setError] = useState('')
  const [friendshipError, setFriendshipError] = useState('')

  const loadFriendships = useCallback(async () => {
    setRelationsLoading(true)
    setFriendshipError('')

    try {
      const { data, error: relationError } = await supabase
        .from('friendships')
        .select('user_low_id, user_high_id, requested_by, status')
        .or(`user_low_id.eq.${userId},user_high_id.eq.${userId}`)

      if (relationError) throw relationError

      const rows = (data || []) as Friendship[]
      setFriendships(rows)

      const otherIds = [...new Set(
        rows.map(row =>
          row.user_low_id === userId ? row.user_high_id : row.user_low_id
        )
      )]

      if (otherIds.length === 0) {
        setRelationProfiles([])
        return
      }

      const { data: people, error: peopleError } = await supabase
        .from('profiles')
        .select('id, username, display_name, avatar_url, is_verified')
        .in('id', otherIds)

      if (peopleError) throw peopleError
      setRelationProfiles((people || []) as Profile[])
    } catch (err) {
      setFriendshipError(
        err instanceof Error ? err.message : 'Unable to load friendships.'
      )
    } finally {
      setRelationsLoading(false)
    }
  }, [userId])

  useEffect(() => {
    void loadFriendships()
  }, [loadFriendships])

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
          uniqueProfiles.set(profile.id, profile as Profile)
        }

        if (!cancelled) {
          setProfiles(Array.from(uniqueProfiles.values()))
        }
      } catch (err) {
        if (!cancelled) {
          setProfiles([])
          setError(
            err instanceof Error ? err.message : 'Unable to search for people.'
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

  const runFriendAction = async (
    profile: Profile,
    action: 'send' | 'accept' | 'reject' | 'cancel' | 'remove'
  ) => {
    if (busyId) return

    setBusyId(profile.id)
    setFriendshipError('')

    const rpcNames = {
      send: 'send_friend_request',
      accept: 'accept_friend_request',
      reject: 'reject_friend_request',
      cancel: 'cancel_friend_request',
      remove: 'remove_friend',
    } as const

    const argumentNames = {
      send: 'p_target_user_id',
      accept: 'p_other_user_id',
      reject: 'p_other_user_id',
      cancel: 'p_target_user_id',
      remove: 'p_other_user_id',
    } as const

    try {
      const { error: actionError } = await supabase.rpc(
        rpcNames[action],
        { [argumentNames[action]]: profile.id }
      )

      if (actionError) throw actionError
      await loadFriendships()
    } catch (err) {
      setFriendshipError(
        err instanceof Error ? err.message : 'The action could not be completed.'
      )
    } finally {
      setBusyId('')
    }
  }

  const getFriendship = (profileId: string) =>
    friendships.find(row =>
      row.user_low_id === profileId || row.user_high_id === profileId
    )

  const incoming = friendships.filter(
    row => row.status === 'pending' && row.requested_by !== userId
  )

  const outgoing = friendships.filter(
    row => row.status === 'pending' && row.requested_by === userId
  )

  const friends = friendships.filter(row => row.status === 'accepted')

  const getRelationProfile = (row: Friendship) => {
    const id = row.user_low_id === userId ? row.user_high_id : row.user_low_id
    return relationProfiles.find(profile => profile.id === id)
  }

  const renderProfile = (
    profile: Profile,
    action: 'send' | 'accept' | 'reject' | 'cancel' | 'remove' | 'none',
    label?: string
  ) => (
    <article className="people-card" key={profile.id}>
      <button
        type="button"
        className="people-profile-button"
        onClick={() => onOpenConversation(profile)}
      >
        <div className="people-avatar">
          {profile.avatar_url ? (
            <img src={profile.avatar_url} alt="" />
          ) : (
            <UserRound size={25} />
          )}
        </div>

        <div className="people-info">
          <strong>
            {profile.display_name}
            {profile.is_verified && (
              <ShieldCheck className="people-verified" size={16} />
            )}
          </strong>
          <span>
            {profile.username ? `@${profile.username}` : 'Shet Net user'}
          </span>
        </div>
      </button>

      <div className="people-card-actions">
        {action === 'send' && (
          <button
            type="button"
            className="people-action primary"
            disabled={busyId === profile.id}
            onClick={() => void runFriendAction(profile, 'send')}
          >
            <UserPlus size={15} />
            {busyId === profile.id ? 'Please wait' : 'Add friend'}
          </button>
        )}

        {action === 'accept' && (
          <>
            <button
              type="button"
              className="people-action primary"
              disabled={busyId === profile.id}
              onClick={() => void runFriendAction(profile, 'accept')}
            >
              <Check size={15} /> Accept
            </button>
            <button
              type="button"
              className="people-action danger"
              disabled={busyId === profile.id}
              onClick={() => void runFriendAction(profile, 'reject')}
              aria-label="Reject request"
            >
              <X size={15} />
            </button>
          </>
        )}

        {action === 'cancel' && (
          <button
            type="button"
            className="people-action"
            disabled={busyId === profile.id}
            onClick={() => void runFriendAction(profile, 'cancel')}
          >
            <Clock size={15} />
            {busyId === profile.id ? 'Please wait' : 'Cancel request'}
          </button>
        )}

        {action === 'remove' && (
          <button
            type="button"
            className="people-action danger"
            disabled={busyId === profile.id}
            onClick={() => void runFriendAction(profile, 'remove')}
          >
            <UserMinus size={15} />
            Remove
          </button>
        )}

        {action === 'none' && label && (
          <span className="people-status">{label}</span>
        )}
      </div>
    </article>
  )

  const renderRelationSection = (
    title: string,
    rows: Friendship[],
    action: 'accept' | 'cancel' | 'remove',
    emptyText: string
  ) => (
    <section className="people-section">
      <div className="people-results-heading">
        <h2>{title}</h2>
        <span>{rows.length}</span>
      </div>

      {rows.length === 0 ? (
        <p className="people-section-empty">{emptyText}</p>
      ) : (
        <div className="people-list">
          {rows.map(row => {
            const profile = getRelationProfile(row)
            return profile ? renderProfile(profile, action) : null
          })}
        </div>
      )}
    </section>
  )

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

      {friendshipError && (
        <div className="people-error">{friendshipError}</div>
      )}

      {relationsLoading ? (
        <div className="people-section-empty">Loading your connections...</div>
      ) : (
        <>
          {renderRelationSection(
            'Friend requests',
            incoming,
            'accept',
            'You have no incoming friend requests.'
          )}

          {renderRelationSection(
            'Sent requests',
            outgoing,
            'cancel',
            'You have no pending sent requests.'
          )}

          {renderRelationSection(
            'Your friends',
            friends,
                    'remove',
            'Your friends will appear here when requests are accepted.'
          )}
        </>
      )}

      <div className="people-results-heading">
        <h2>Discover people</h2>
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
          {profiles.map(profile => {
            const relation = getFriendship(profile.id)

            let action: 'send' | 'cancel' | 'accept' | 'none' = 'send'
            let label = ''

            if (relation?.status === 'accepted') {
              action = 'none'
              label = 'Friends'
            } else if (relation?.status === 'pending') {
              if (relation.requested_by === userId) {
                action = 'none'
                label = 'Request sent'
              } else {
                action = 'accept'
              }
            }

            return renderProfile(profile, action, label)
          })}
        </div>
      )}
    </section>
  )
}
