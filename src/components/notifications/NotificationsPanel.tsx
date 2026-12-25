import { useCallback, useEffect, useState } from 'react'
import { Bell, Check, X, UserRound } from 'lucide-react'
import { getSupabase } from '../../lib/supabase'
import './notifications.css'

type RequestProfile = {
  id: string
  username: string | null
  display_name: string
  avatar_url: string | null
  is_verified: boolean
}

type FriendshipRequest = {
  user_low_id: string
  user_high_id: string
  requested_by: string
  status: 'pending' | 'accepted'
}

type Props = {
  userId: string
}

const supabase = getSupabase()

export default function NotificationsPanel({ userId }: Props) {
  const [requests, setRequests] = useState<RequestProfile[]>([])
  const [open, setOpen] = useState(false)
  const [loading, setLoading] = useState(true)
  const [busyId, setBusyId] = useState('')
  const [error, setError] = useState('')

  const loadRequests = useCallback(async () => {
    try {
      const { data, error: requestError } = await supabase
        .from('friendships')
        .select('user_low_id, user_high_id, requested_by, status')
        .eq('status', 'pending')
        .or(`user_low_id.eq.${userId},user_high_id.eq.${userId}`)

      if (requestError) throw requestError

      const incoming = ((data || []) as FriendshipRequest[])
        .filter(item => item.requested_by !== userId)

      const senderIds = [...new Set(incoming.map(item => item.requested_by))]

      if (senderIds.length === 0) {
        setRequests([])
        return
      }

      const { data: profiles, error: profilesError } = await supabase
        .from('profiles')
        .select('id, username, display_name, avatar_url, is_verified')
        .in('id', senderIds)

      if (profilesError) throw profilesError

      const profileMap = new Map(
        ((profiles || []) as RequestProfile[]).map(profile => [profile.id, profile])
      )

      setRequests(
        senderIds
          .map(id => profileMap.get(id))
          .filter((profile): profile is RequestProfile => Boolean(profile))
      )
      setError('')
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load notifications.')
    } finally {
      setLoading(false)
    }
  }, [userId])

  useEffect(() => {
    void loadRequests()

    const channel = supabase
      .channel(`friendship-notifications-${userId}`)
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'friendships' },
        () => { void loadRequests() }
      )
      .subscribe()

    return () => {
      void supabase.removeChannel(channel)
    }
  }, [loadRequests, userId])

  const runAction = async (profile: RequestProfile, action: 'accept' | 'reject') => {
    if (busyId) return

    setBusyId(profile.id)
    setError('')

    try {
      const { error: actionError } = await supabase.rpc(
        action === 'accept' ? 'accept_friend_request' : 'reject_friend_request',
        { p_other_user_id: profile.id }
      )

      if (actionError) throw actionError

      await loadRequests()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'The action could not be completed.')
    } finally {
      setBusyId('')
    }
  }

  return (
    <div className="notifications-wrap">
      <button
        type="button"
        className="icon-button notification-button"
        aria-label="Notifications"
        aria-expanded={open}
        onClick={() => setOpen(value => !value)}
      >
        <Bell size={20} />
        {requests.length > 0 && <span className="notification-count">{requests.length}</span>}
      </button>

      {open && (
        <section className="notifications-panel" dir="auto">
          <header className="notifications-heading">
            <strong>Notifications</strong>
            <button type="button" aria-label="Close notifications" onClick={() => setOpen(false)}>
              <X size={18} />
            </button>
          </header>

          <div className="notifications-section-title">
            Friend requests
            <span>{requests.length}</span>
          </div>

          {loading ? (
            <p className="notifications-empty">Loading...</p>
          ) : requests.length === 0 ? (
            <p className="notifications-empty">No new friend requests.</p>
          ) : (
            <div className="notifications-list">
              {requests.map(profile => (
                <article className="notification-request" key={profile.id}>
                  <div className="notification-avatar">
                    {profile.avatar_url ? (
                      <img src={profile.avatar_url} alt="" />
                    ) : (
                      <UserRound size={21} />
                    )}
                  </div>

                  <div className="notification-details">
                    <strong>{profile.display_name || profile.username || 'User'}</strong>
                    {profile.username && <span>@{profile.username}</span>}
                    <small>Sent you a friend request</small>

                    <div className="notification-actions">
                      <button
                        type="button"
                        className="notification-accept"
                        disabled={busyId !== ''}
                        onClick={() => void runAction(profile, 'accept')}
                      >
                        <Check size={15} /> Accept
                      </button>
                      <button
                        type="button"
                        className="notification-reject"
                        disabled={busyId !== ''}
                        onClick={() => void runAction(profile, 'reject')}
                      >
                        <X size={15} /> Reject
                      </button>
                    </div>
                  </div>
                </article>
              ))}
            </div>
          )}

          {error && <p className="notifications-error">{error}</p>}
        </section>
      )}
    </div>
  )
}
