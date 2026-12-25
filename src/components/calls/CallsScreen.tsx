import { useCallback, useEffect, useState } from 'react'
import {
  Phone, Video, PhoneIncoming, PhoneOutgoing,
  PhoneMissed, PhoneOff, RefreshCw, UserRound,
  Check, X, Clock,
} from 'lucide-react'
import { getSupabase } from '../../lib/supabase'
import CallSession from './CallSession'
import type { Profile } from '../people/PeopleScreen'
import './calls.css'

type Props = {
  userId: string
}

type CallRow = {
  id: string
  conversation_id: string
  created_by: string
  call_type: 'audio' | 'video'
  status: string
  created_at: string
  answered_at: string | null
  ended_at: string | null
}

type ParticipantRow = {
  call_id: string
  user_id: string
  status: string
  invited_at: string
}

type HistoryItem = {
  call: CallRow
  participant: ParticipantRow
  profile: Profile | null
  outgoing: boolean
}

const supabase = getSupabase()

export default function CallsScreen({ userId }: Props) {
  const [friends, setFriends] = useState<Profile[]>([])
  const [history, setHistory] = useState<HistoryItem[]>([])
  const [incoming, setIncoming] = useState<HistoryItem[]>([])
  const [loading, setLoading] = useState(true)
  const [busyId, setBusyId] = useState('')
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')

  const loadData = useCallback(async () => {
    setError('')

    try {
      const [friendshipsResult, membershipsResult] = await Promise.all([
        supabase
          .from('friendships')
          .select('user_low_id, user_high_id')
          .eq('status', 'accepted')
          .or(`user_low_id.eq.${userId},user_high_id.eq.${userId}`),

        supabase
          .from('call_participants')
          .select('call_id, user_id, status, invited_at')
          .eq('user_id', userId)
          .order('invited_at', { ascending: false })
          .limit(50),
      ])

      if (friendshipsResult.error) throw friendshipsResult.error
      if (membershipsResult.error) throw membershipsResult.error

      const friendIds = [
        ...new Set((friendshipsResult.data || []).map(row =>
          row.user_low_id === userId
            ? row.user_high_id
            : row.user_low_id
        )),
      ]

      const callIds = [
        ...new Set((membershipsResult.data || []).map(row => row.call_id)),
      ]

      const [profilesResult, callsResult] = await Promise.all([
        friendIds.length
          ? supabase
              .from('profiles')
              .select('id, username, display_name, avatar_url, is_verified')
              .in('id', friendIds)
          : Promise.resolve({ data: [], error: null }),

        callIds.length
          ? supabase
              .from('calls')
              .select('id, conversation_id, created_by, call_type, status, created_at, answered_at, ended_at')
              .in('id', callIds)
              .order('created_at', { ascending: false })
          : Promise.resolve({ data: [], error: null }),
      ])

      if (profilesResult.error) throw profilesResult.error
      if (callsResult.error) throw callsResult.error

      const profileMap = new Map<string, Profile>(
        ((profilesResult.data || []) as Profile[]).map(profile => [
          profile.id,
          profile,
        ])
      )

      const calls = (callsResult.data || []) as CallRow[]
      const participants = (membershipsResult.data || []) as ParticipantRow[]

      const otherParticipantsResult = callIds.length
        ? await supabase
            .from('call_participants')
            .select('call_id, user_id, status, invited_at')
            .in('call_id', callIds)
        : { data: [], error: null }

      if (otherParticipantsResult.error) {
        throw otherParticipantsResult.error
      }

      const allParticipants =
        (otherParticipantsResult.data || []) as ParticipantRow[]

      const missingProfileIds = [
        ...new Set(
          allParticipants
            .map(row => row.user_id)
            .filter(id => id !== userId && !profileMap.has(id))
        ),
      ]

      if (missingProfileIds.length) {
        const { data, error: profileError } = await supabase
          .from('profiles')
          .select('id, username, display_name, avatar_url, is_verified')
          .in('id', missingProfileIds)

        if (profileError) throw profileError

        for (const profile of (data || []) as Profile[]) {
          profileMap.set(profile.id, profile)
        }
      }

      setFriends((profilesResult.data || []) as Profile[])

      const items: HistoryItem[] = participants
        .map(participant => {
          const call = calls.find(item => item.id === participant.call_id)
          if (!call) return null

          const otherParticipant = allParticipants.find(
            row =>
              row.call_id === call.id &&
              row.user_id !== userId
          )

          return {
            call,
            participant,
            profile: otherParticipant
              ? profileMap.get(otherParticipant.user_id) || null
              : null,
            outgoing: call.created_by === userId,
          }
        })
        .filter((item): item is HistoryItem => item !== null)

      setHistory(items)

      setIncoming(
        items.filter(item =>
          item.participant.status === 'ringing' &&
          item.call.status === 'ringing' &&
          !item.outgoing
        )
      )
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Unable to load calls.'
      )
    } finally {
      setLoading(false)
    }
  }, [userId])

  useEffect(() => {
    loadData()

    const channel = supabase
      .channel(`calls-user-${userId}`)
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'call_participants',
          filter: `user_id=eq.${userId}`,
        },
        () => loadData()
      )
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'calls',
        },
        () => loadData()
      )
      .subscribe()

    return () => {
      supabase.removeChannel(channel)
    }
  }, [userId, loadData])

  const startCall = async (
    profile: Profile,
    callType: 'audio' | 'video'
  ) => {
    setBusyId(profile.id)
    setError('')
    setNotice('')

    try {
      const { data: myMemberships, error: myError } = await supabase
        .from('conversation_members')
        .select('conversation_id')
        .eq('user_id', userId)

      if (myError) throw myError

      const { data: theirMemberships, error: theirError } = await supabase
        .from('conversation_members')
        .select('conversation_id')
        .eq('user_id', profile.id)

      if (theirError) throw theirError

      const myIds = new Set(
        (myMemberships || []).map(row => row.conversation_id)
      )

      const sharedIds = [
        ...new Set(
          (theirMemberships || [])
            .map(row => row.conversation_id)
            .filter(id => myIds.has(id))
        ),
      ]

      let conversationId: string | null = null

      if (sharedIds.length) {
        const { data, error: conversationError } = await supabase
          .from('conversations')
          .select('id')
          .in('id', sharedIds)
          .eq('is_group', false)
          .limit(1)

        if (conversationError) throw conversationError
        conversationId = data?.[0]?.id || null
      }

      if (!conversationId) {
        const { data, error: createError } = await supabase.rpc(
          'create_conversation',
          {
            p_is_group: false,
            p_title: null,
            p_member_ids: [profile.id],
          }
        )

        if (createError) throw createError
        conversationId = data
      }

      if (!conversationId) {
        throw new Error('Could not create or find the conversation.')
      }

      const { error: callError } = await supabase.rpc('start_call', {
        p_conversation_id: conversationId,
        p_call_type: callType,
      })

      if (callError) throw callError

      setNotice(
        `تم إرسال دعوة ${callType === 'video' ? 'مكالمة فيديو' : 'مكالمة صوتية'} إلى ${profile.display_name}.`
      )

      await loadData()
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'تعذر بدء المكالمة.'
      )
    } finally {
      setBusyId('')
    }
  }

  const respondToCall = async (
    item: HistoryItem,
    accept: boolean
  ) => {
    setBusyId(item.call.id)
    setError('')
    setNotice('')

    try {
      const { error: rpcError } = await supabase.rpc(
        'respond_to_call',
        {
          p_call_id: item.call.id,
          p_accept: accept,
        }
      )

      if (rpcError) throw rpcError

      setNotice(
        accept
          ? 'تم قبول الدعوة.'
          : 'تم رفض المكالمة.'
      )

      await loadData()
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'تعذر تنفيذ العملية.'
      )
    } finally {
      setBusyId('')
    }
  }

  const endCall = async (callId: string) => {
    setBusyId(callId)
    setError('')
    setNotice('')

    try {
      const { error: rpcError } = await supabase.rpc(
        'end_call',
        { p_call_id: callId }
      )

      if (rpcError) throw rpcError

      setNotice('تم إنهاء المكالمة.')
      await loadData()
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'تعذر إنهاء المكالمة.'
      )
    } finally {
      setBusyId('')
    }
  }

  const getCallStatus = (item: HistoryItem) => {
    if (item.call.status === 'active') return 'مكالمة نشطة'
    if (item.call.status === 'ringing') {
      return item.outgoing ? 'بانتظار الرد' : 'مكالمة واردة'
    }
    if (item.call.status === 'missed') return 'مكالمة فائتة'
    if (item.call.status === 'rejected') return 'مكالمة مرفوضة'
    if (item.call.status === 'cancelled') return 'مكالمة ملغاة'
    if (item.participant.status === 'rejected') return 'تم الرفض'
    return 'انتهت المكالمة'
  }

  const formatCallDate = (date: string) =>
    new Date(date).toLocaleString('ar', {
      dateStyle: 'medium',
      timeStyle: 'short',
    })


  const activeCalls = history.filter(
    item => item.call.status === 'active'
  )

  return (
    <div className="calls-screen" dir="rtl">
      <header className="calls-header">
        <div>
          <h1>المكالمات</h1>
          <p>تواصل صوتياً أو عبر الفيديو مع أصدقائك</p>
        </div>

        <button
          className="calls-refresh"
          onClick={() => {
            setLoading(true)
            loadData()
          }}
          disabled={loading}
          title="تحديث"
        >
          <RefreshCw size={19} />
        </button>
      </header>

      {error && <div className="calls-alert error">{error}</div>}
      {notice && <div className="calls-alert success">{notice}</div>}

      {incoming.length > 0 && (
        <section className="calls-section">
          <h2><PhoneIncoming size={19} /> المكالمات الواردة</h2>

          {incoming.map(item => (
            <article className="call-card incoming" key={item.call.id}>
              <div className="call-person">
                {item.profile?.avatar_url ? (
                  <img src={item.profile.avatar_url} alt="" />
                ) : (
                  <div className="call-avatar">
                    <UserRound size={23} />
                  </div>
                )}

                <div>
                  <strong>{item.profile?.display_name || 'مستخدم'}</strong>
                  <span>
                    {item.call.call_type === 'video'
                      ? 'مكالمة فيديو واردة'
                      : 'مكالمة صوتية واردة'}
                  </span>
                </div>
              </div>

              <div className="call-actions">
                <button
                  className="call-action accept"
                  onClick={() => respondToCall(item, true)}
                  disabled={busyId === item.call.id}
                >
                  <Check size={17} /> قبول
                </button>

                <button
                  className="call-action decline"
                  onClick={() => respondToCall(item, false)}
                  disabled={busyId === item.call.id}
                >
                  <X size={17} /> رفض
                </button>
              </div>
            </article>
          ))}
        </section>
      )}

      {activeCalls.length > 0 && (
        <section className="calls-section">
          <h2><Phone size={19} /> المكالمات النشطة</h2>

          {activeCalls.map(item => (
            <article className="call-card active call-active-session" key={item.call.id}>
              {item.profile ? (
                <CallSession
                  callId={item.call.id}
                  userId={userId}
                  remoteUserId={item.profile.id}
                  callType={item.call.call_type}
                  isCaller={item.outgoing}
                  onEnd={() => endCall(item.call.id)}
                />
              ) : (
                <div className="call-person">
                  <strong>تعذر تحديد الطرف الآخر لهذه المكالمة.</strong>
                  <button
                    className="call-action decline"
                    onClick={() => endCall(item.call.id)}
                    disabled={busyId === item.call.id}
                  >
                    <PhoneOff size={17} /> إنهاء
                  </button>
                </div>
              )}
            </article>
          ))}
        </section>
      )}

      <section className="calls-section">
        <h2><UserRound size={19} /> ابدأ مكالمة</h2>

        {loading && friends.length === 0 ? (
          <div className="calls-empty">جارٍ تحميل الأصدقاء...</div>
        ) : friends.length === 0 ? (
          <div className="calls-empty">
            لا يوجد أصدقاء متاحون لبدء مكالمة معهم.
          </div>
        ) : (
          <div className="calls-friends">
            {friends.map(profile => (
              <article className="call-card friend" key={profile.id}>
                <div className="call-person">
                  {profile.avatar_url ? (
                    <img src={profile.avatar_url} alt="" />
                  ) : (
                    <div className="call-avatar">
                      <UserRound size={22} />
                    </div>
                  )}

                  <div>
                    <strong>{profile.display_name}</strong>
                    <span>
                      {profile.is_verified ? 'حساب موثّق' : 'صديق'}
                    </span>
                  </div>
                </div>

                <div className="call-actions">
                  <button
                    className="call-action audio"
                    onClick={() => startCall(profile, 'audio')}
                    disabled={busyId === profile.id}
                    title="مكالمة صوتية"
                  >
                    <Phone size={17} />
                    <span>صوتية</span>
                  </button>

                  <button
                    className="call-action video"
                    onClick={() => startCall(profile, 'video')}
                    disabled={busyId === profile.id}
                    title="مكالمة فيديو"
                  >
                    <Video size={17} />
                    <span>فيديو</span>
                  </button>
                </div>
              </article>
            ))}
          </div>
        )}
      </section>

      <section className="calls-section">
        <h2><Clock size={19} /> سجل المكالمات</h2>

        {loading && history.length === 0 ? (
          <div className="calls-empty">جارٍ تحميل السجل...</div>
        ) : history.length === 0 ? (
          <div className="calls-empty">لا توجد مكالمات سابقة.</div>
        ) : (
          <div className="calls-history">
            {history.map(item => (
              <article className="call-card history" key={item.call.id}>
                <div className="call-person">
                  <div className="call-avatar">
                    {item.call.status === 'missed'
                      ? <PhoneMissed size={20} />
                      : item.outgoing
                        ? <PhoneOutgoing size={20} />
                        : <PhoneIncoming size={20} />}
                  </div>

                  <div>
                    <strong>{item.profile?.display_name || 'مستخدم'}</strong>
                    <span>{getCallStatus(item)}</span>
                    <small>{formatCallDate(item.call.created_at)}</small>
                  </div>
                </div>

                <span className="call-type">
                  {item.call.call_type === 'video' ? 'فيديو' : 'صوت'}
                </span>
              </article>
            ))}
          </div>
        )}
      </section>
    </div>
  )
}
