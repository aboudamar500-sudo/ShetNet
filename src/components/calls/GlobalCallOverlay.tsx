import { useCallback, useEffect, useState } from 'react'
import { Phone, Video, Check, X, PhoneOff, UserRound } from 'lucide-react'
import { getSupabase } from '../../lib/supabase'
import CallSession from './CallSession'
import type { Profile } from '../people/PeopleScreen'
import './global-call.css'

type CallInfo = {
  id: string
  created_by: string
  call_type: 'audio' | 'video'
  status: string
  profile: Profile | null
}

type Props = {
  userId: string
}

const supabase = getSupabase()

export default function GlobalCallOverlay({ userId }: Props) {
  const [call, setCall] = useState<CallInfo | null>(null)
  const [busy, setBusy] = useState(false)

  const loadCall = useCallback(async () => {
    try {
      const { data: memberships, error: membershipError } = await supabase
        .from('call_participants')
        .select('call_id, user_id, status, invited_at')
        .eq('user_id', userId)
        .order('invited_at', { ascending: false })
        .limit(20)

      if (membershipError) throw membershipError

      const ids = [...new Set((memberships || []).map(row => row.call_id))]

      if (!ids.length) {
        setCall(null)
        return
      }

      const { data: calls, error: callsError } = await supabase
        .from('calls')
        .select('id, created_by, call_type, status, created_at')
        .in('id', ids)
        .in('status', ['ringing', 'active'])
        .order('created_at', { ascending: false })

      if (callsError) throw callsError

      const selected = calls?.[0]

      if (!selected) {
        setCall(null)
        return
      }

      const { data: participants, error: participantsError } = await supabase
        .from('call_participants')
        .select('user_id')
        .eq('call_id', selected.id)

      if (participantsError) throw participantsError

      const otherUserId = participants?.find(
        row => row.user_id !== userId
      )?.user_id

      let profile: Profile | null = null

      if (otherUserId) {
        const { data, error: profileError } = await supabase
          .from('profiles')
          .select('id, username, display_name, avatar_url, is_verified')
          .eq('id', otherUserId)
          .maybeSingle()

        if (profileError) throw profileError
        profile = data as Profile | null
      }

      setCall({
        id: selected.id,
        created_by: selected.created_by,
        call_type: selected.call_type,
        status: selected.status,
        profile,
      })
    } catch (error) {
      console.error('Global call monitor:', error)
    }
  }, [userId])

  useEffect(() => {
    void loadCall()

    const channel = supabase
      .channel(`global-call-monitor-${userId}`)
      .on('postgres_changes', {
        event: '*',
        schema: 'public',
        table: 'calls',
      }, () => void loadCall())
      .on('postgres_changes', {
        event: '*',
        schema: 'public',
        table: 'call_participants',
        filter: `user_id=eq.${userId}`,
      }, () => void loadCall())
      .subscribe()

    return () => {
      void supabase.removeChannel(channel)
    }
  }, [userId, loadCall])

  const respond = async (accept: boolean) => {
    if (!call || busy) return
    setBusy(true)

    try {
      const { error } = await supabase.rpc('respond_to_call', {
        p_call_id: call.id,
        p_accept: accept,
      })

      if (error) throw error
      await loadCall()
    } catch (error) {
      console.error('Call response:', error)
    } finally {
      setBusy(false)
    }
  }

  const endCall = async () => {
    if (!call || busy) return
    setBusy(true)

    try {
      const { error } = await supabase.rpc('end_call', {
        p_call_id: call.id,
      })

      if (error) throw error
      setCall(null)
    } catch (error) {
      console.error('End call:', error)
    } finally {
      setBusy(false)
      void loadCall()
    }
  }

  const outgoing = call?.created_by === userId

  useEffect(() => {
    if (!call || call.status !== 'ringing' || !outgoing) return

    let context: AudioContext | null = null
    let oscillator: OscillatorNode | null = null
    let gain: GainNode | null = null
    let interval = 0
    let enabled = false

    try {
      context = new AudioContext()
      oscillator = context.createOscillator()
      gain = context.createGain()

      oscillator.frequency.value = 425
      gain.gain.value = 0
      oscillator.connect(gain)
      gain.connect(context.destination)
      oscillator.start()

      void context.resume()

      interval = window.setInterval(() => {
        enabled = !enabled
        gain!.gain.setTargetAtTime(
          enabled ? 0.045 : 0,
          context!.currentTime,
          0.04
        )
      }, 450)
    } catch (error) {
      console.warn('Ringback audio unavailable:', error)
    }

    return () => {
      window.clearInterval(interval)

      try {
        oscillator?.stop()
        void context?.close()
      } catch {
        // Audio context already closed.
      }
    }
  }, [call?.id, call?.status, outgoing])

  if (!call) return null

  const name = call.profile?.display_name || 'مستخدم'
  const isVideo = call.call_type === 'video'

  if (call.status === 'active' && call.profile) {
    return (
      <div className="global-call-overlay active">
        <CallSession
          callId={call.id}
          userId={userId}
          remoteUserId={call.profile.id}
          callType={call.call_type}
          isCaller={!!outgoing}
          onEnd={endCall}
        />
      </div>
    )
  }

  return (
    <div className="global-call-overlay" dir="rtl">
      <div className="global-call-content">
        <div className="global-call-avatar">
          {call.profile?.avatar_url
            ? <img src={call.profile.avatar_url} alt="" />
            : <UserRound size={54} />}
        </div>

        <h2>{name}</h2>

        <div className="global-call-type">
          {isVideo ? <Video size={19} /> : <Phone size={19} />}
          {isVideo ? 'مكالمة فيديو' : 'مكالمة صوتية'}
        </div>

        <p className="global-call-status">
          {outgoing ? 'يرن…' : 'مكالمة واردة'}
        </p>

        <div className="global-call-actions">
          {outgoing ? (
            <button
              className="global-call-button reject"
              onClick={endCall}
              disabled={busy}
            >
              <PhoneOff size={25} />
              <span>إلغاء</span>
            </button>
          ) : (
            <>
              <button
                className="global-call-button reject"
                onClick={() => void respond(false)}
                disabled={busy}
              >
                <X size={25} />
                <span>رفض</span>
              </button>

              <button
                className="global-call-button accept"
                onClick={() => void respond(true)}
                disabled={busy}
              >
                <Check size={25} />
                <span>قبول</span>
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  )
}
