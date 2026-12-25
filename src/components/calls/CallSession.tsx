import { useEffect, useRef, useState } from 'react'
import { Mic, MicOff, Video, VideoOff, PhoneOff } from 'lucide-react'
import { getSupabase } from '../../lib/supabase'

type Props = {
  callId: string
  userId: string
  remoteUserId: string
  callType: 'audio' | 'video'
  isCaller: boolean
  onEnd: () => void
}

type SignalRow = {
    id: string
  sender_id: string
  recipient_id: string
  signal_type: 'offer' | 'answer' | 'ice_candidate'
  payload: RTCSessionDescriptionInit | RTCIceCandidateInit
}

const supabase = getSupabase()

export default function CallSession({
  callId,
  userId,
  remoteUserId,
  callType,
  isCaller,
  onEnd,
}: Props) {
  const localVideoRef = useRef<HTMLVideoElement>(null)
  const remoteVideoRef = useRef<HTMLVideoElement>(null)
  const remoteAudioRef = useRef<HTMLAudioElement>(null)
  const localStreamRef = useRef<MediaStream | null>(null)

  const [status, setStatus] = useState('جارٍ تجهيز الاتصال...')
  const [error, setError] = useState('')
  const [muted, setMuted] = useState(false)
  const [cameraEnabled, setCameraEnabled] = useState(true)

  useEffect(() => {
    let mounted = true
    let peer: RTCPeerConnection | null = null
    let channel: ReturnType<typeof supabase.channel> | null = null
    let localStream: MediaStream | null = null
    let remoteStream: MediaStream | null = null
    let remoteDescriptionReady = false
    const pendingCandidates: RTCIceCandidateInit[] = []
    const processedSignalIds = new Set<string>()

    const sendSignal = async (
      signalType: SignalRow['signal_type'],
      payload: RTCSessionDescriptionInit | RTCIceCandidateInit
    ) => {
      const { error: signalError } = await supabase
        .from('call_signals')
        .insert({
          call_id: callId,
          sender_id: userId,
          recipient_id: remoteUserId,
          signal_type: signalType,
          payload,
        })

      if (signalError) throw signalError
    }

    const addRemoteCandidate = async (candidate: RTCIceCandidateInit) => {
      if (!peer) return

      if (!remoteDescriptionReady) {
        pendingCandidates.push(candidate)
        return
      }

      await peer.addIceCandidate(new RTCIceCandidate(candidate))
    }

    const flushCandidates = async () => {
      if (!peer) return

      remoteDescriptionReady = true

      while (pendingCandidates.length) {
        const candidate = pendingCandidates.shift()
        if (candidate) {
          await peer.addIceCandidate(new RTCIceCandidate(candidate))
        }
      }
    }

    const handleSignal = async (signal: SignalRow) => {
      if (processedSignalIds.has(signal.id)) return
      processedSignalIds.add(signal.id)
      if (!peer || signal.sender_id !== remoteUserId) return

      try {
        if (signal.signal_type === 'offer' && !isCaller) {
          await peer.setRemoteDescription(
            new RTCSessionDescription(
              signal.payload as RTCSessionDescriptionInit
            )
          )

          await flushCandidates()

          const answer = await peer.createAnswer()
          await peer.setLocalDescription(answer)

          await sendSignal('answer', {
            type: answer.type,
            sdp: answer.sdp,
          })

          if (mounted) setStatus('تم إرسال الإجابة، جارٍ الاتصال...')
          return
        }

        if (signal.signal_type === 'answer' && isCaller) {
          await peer.setRemoteDescription(
            new RTCSessionDescription(
              signal.payload as RTCSessionDescriptionInit
            )
          )

          await flushCandidates()
          if (mounted) setStatus('تم قبول الاتصال، جارٍ إنشاء الوسائط...')
          return
        }

        if (signal.signal_type === 'ice_candidate') {
          await addRemoteCandidate(
            signal.payload as RTCIceCandidateInit
          )
        }
      } catch (err) {
        if (mounted) {
          setError(
            err instanceof Error ? err.message : 'حدث خطأ في تبادل الإشارات.'
          )
        }
      }
    }

    const initialize = async () => {
      try {
        if (!navigator.mediaDevices?.getUserMedia) {
          throw new Error('المتصفح لا يدعم الوصول إلى الميكروفون أو الكاميرا. افتح الموقع عبر HTTPS.')
        }

        localStream = await navigator.mediaDevices.getUserMedia({
          audio: true,
          video: callType === 'video',
        })

        if (!mounted) {
          localStream.getTracks().forEach(track => track.stop())
          return
        }

        localStreamRef.current = localStream

        if (localVideoRef.current) {
          localVideoRef.current.srcObject = localStream
        }

        peer = new RTCPeerConnection({
          iceServers: [
            { urls: 'stun:stun.l.google.com:19302' },
          ],
        })

        localStream.getTracks().forEach(track => {
          peer?.addTrack(track, localStream as MediaStream)
        })

        peer.ontrack = event => {
          remoteStream = event.streams[0] || new MediaStream([event.track])

          if (callType === 'video' && remoteVideoRef.current) {
            remoteVideoRef.current.srcObject = remoteStream
          } else if (callType === 'audio' && remoteAudioRef.current) {
            remoteAudioRef.current.srcObject = remoteStream
          }
        }


        peer.onicecandidate = event => {
          if (!event.candidate) return

          void sendSignal(
            'ice_candidate',
            event.candidate.toJSON()
          ).catch(err => {
            if (mounted) {
              setError(
                err instanceof Error ? err.message : 'تعذر إرسال بيانات الشبكة.'
              )
            }
          })
        }

        peer.onconnectionstatechange = () => {
          if (!mounted || !peer) return

          if (peer.connectionState === 'connected') {
            setStatus('المكالمة متصلة')
          } else if (peer.connectionState === 'connecting') {
            setStatus('جارٍ الاتصال بالطرف الآخر...')
          } else if (peer.connectionState === 'disconnected') {
            setStatus('انقطع الاتصال مؤقتاً، جارٍ إعادة المحاولة...')
          } else if (peer.connectionState === 'failed') {
            setStatus('فشل الاتصال. قد تحتاج الشبكة إلى خادم TURN.')
          } else if (peer.connectionState === 'closed') {
            setStatus('تم إغلاق الاتصال')
          }
        }

        channel = supabase
          .channel(`call-signals-${callId}-${userId}`)
          .on(
            'postgres_changes',
            {
              event: 'INSERT',
              schema: 'public',
              table: 'call_signals',
              filter: `call_id=eq.${callId}`,
            },
            payload => {
              const signal = payload.new as SignalRow

              if (signal.recipient_id === userId) {
                void handleSignal(signal)
              }
            }
          )

        await new Promise<void>((resolve, reject) => {
          const timeout = window.setTimeout(() => {
            reject(new Error('انتهت مهلة الاتصال بخدمة الإشارات.'))
          }, 15000)

          channel?.subscribe(channelStatus => {
            if (channelStatus === 'SUBSCRIBED') {
              window.clearTimeout(timeout)
              resolve()
            } else if (channelStatus === 'CHANNEL_ERROR' || channelStatus === 'TIMED_OUT') {
              window.clearTimeout(timeout)
              reject(new Error('تعذر الاشتراك في قناة إشارات المكالمة.'))
            }
          })
        })

        if (!mounted || !peer) return

        const { data: pendingSignals, error: pendingSignalsError } = await supabase
          .from('call_signals')
          .select('id,sender_id,recipient_id,signal_type,payload')
          .eq('call_id', callId)
          .eq('recipient_id', userId)
          .order('created_at', { ascending: true })

        if (pendingSignalsError) throw pendingSignalsError

        for (const signal of pendingSignals || []) {
          await handleSignal(signal as SignalRow)
        }

        if (!mounted || !peer) return

        if (isCaller) {
          const offer = await peer.createOffer()
          await peer.setLocalDescription(offer)

          await sendSignal('offer', {
            type: offer.type,
            sdp: offer.sdp,
          })

          if (mounted) setStatus('تم إرسال طلب الاتصال، بانتظار الطرف الآخر...')
        } else {
          setStatus('بانتظار عرض الاتصال...')
        }
      } catch (err) {
        if (mounted) {
          setError(
            err instanceof Error ? err.message : 'تعذر تهيئة المكالمة.'
          )
          setStatus('تعذر بدء الاتصال')
        }
      }
    }

    void initialize()

    return () => {
      mounted = false

      if (channel) {
        void supabase.removeChannel(channel)
      }

      peer?.close()

      localStream?.getTracks().forEach(track => track.stop())
      remoteStream?.getTracks().forEach(track => track.stop())

      localStreamRef.current = null
    }
  }, [callId, userId, remoteUserId, callType, isCaller])

  const toggleMute = () => {
    const next = !muted

    localStreamRef.current?.getAudioTracks().forEach(track => {
      track.enabled = !next
    })

    setMuted(next)
  }

  const toggleCamera = () => {
    const next = !cameraEnabled

    localStreamRef.current?.getVideoTracks().forEach(track => {
      track.enabled = !next
    })

    setCameraEnabled(next)
  }

  return (
    <section className="call-session" dir="rtl">
      <div className="call-session-status">
        <strong>{callType === 'video' ? 'مكالمة فيديو' : 'مكالمة صوتية'}</strong>
        <span>{status}</span>
        {error && <p className="calls-alert error">{error}</p>}
      </div>

      {callType === 'video' && (
        <div className="call-session-videos">
          <video
            ref={remoteVideoRef}
            className="call-remote-video"
            autoPlay
            playsInline
          />
          <video
            ref={localVideoRef}
            className="call-local-video"
            autoPlay
            muted
            playsInline
          />
        </div>
      )}

      {callType === 'audio' && <audio ref={remoteAudioRef} autoPlay />}

      <div className="call-session-controls">
        <button
          type="button"
          className={`call-action ${muted ? 'decline' : 'audio'}`}
          onClick={toggleMute}
          title={muted ? 'تشغيل الميكروفون' : 'كتم الميكروفون'}
        >
          {muted ? <MicOff size={19} /> : <Mic size={19} />}
          <span>{muted ? 'إلغاء الكتم' : 'كتم'}</span>
        </button>

        {callType === 'video' && (
          <button
            type="button"
            className={`call-action ${cameraEnabled ? 'video' : 'decline'}`}
            onClick={toggleCamera}
            title={cameraEnabled ? 'إيقاف الكاميرا' : 'تشغيل الكاميرا'}
          >
            {cameraEnabled ? <Video size={19} /> : <VideoOff size={19} />}
            <span>{cameraEnabled ? 'إيقاف الكاميرا' : 'تشغيل الكاميرا'}</span>
          </button>
        )}

        <button
          type="button"
          className="call-action decline"
          onClick={onEnd}
        >
          <PhoneOff size={19} />
          <span>إنهاء المكالمة</span>
        </button>
      </div>
    </section>
  )
}
