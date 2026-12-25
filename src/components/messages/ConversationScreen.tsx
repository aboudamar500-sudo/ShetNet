import { useEffect, useRef, useState } from 'react'
import { ArrowLeft, Send, UserRound, ShieldCheck } from 'lucide-react'
import { getSupabase } from '../../lib/supabase'
import './conversation.css'

type Profile = {
  id: string
  display_name: string
  username: string | null
  avatar_url: string | null
  is_verified: boolean
}

type Message = {
  id: string
  conversation_id: string
  sender_id: string
  content: string
  created_at: string
}

type Props = {
  userId: string
  conversationId: string
  profile: Profile
  onBack: () => void
}

const supabase = getSupabase()

export default function ConversationScreen({
  userId,
  conversationId,
  profile,
  onBack,
}: Props) {
  const [messages, setMessages] = useState<Message[]>([])
  const [content, setContent] = useState('')
  const [loading, setLoading] = useState(true)
  const [sending, setSending] = useState(false)
  const [error, setError] = useState('')
  const bottomRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    let cancelled = false

    async function loadMessages() {
      setLoading(true)
      setError('')

      const { data, error: fetchError } = await supabase
        .from('messages')
        .select('id, conversation_id, sender_id, content, created_at')
        .eq('conversation_id', conversationId)
        .order('created_at', { ascending: true })
        .limit(100)

      if (cancelled) return

      if (fetchError) {
        setError(fetchError.message)
      } else {
        setMessages(data || [])
      }

      setLoading(false)
    }

    loadMessages()

    const channel = supabase
      .channel(`conversation-${conversationId}`)
      .on(
        'postgres_changes',
        {
          event: 'INSERT',
          schema: 'public',
          table: 'messages',
          filter: `conversation_id=eq.${conversationId}`,
        },
        payload => {
          const message = payload.new as Message

          setMessages(previous =>
            previous.some(item => item.id === message.id)
              ? previous
              : [...previous, message]
          )
        }
      )
      .subscribe()

    return () => {
      cancelled = true
      supabase.removeChannel(channel)
    }
  }, [conversationId])

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' })
  }, [messages])

  async function sendMessage(event: React.FormEvent) {
    event.preventDefault()

    const text = content.trim()
    if (!text || sending) return

    setSending(true)
    setError('')

    const { data, error: sendError } = await supabase
      .from('messages')
      .insert({
        conversation_id: conversationId,
        sender_id: userId,
        content: text,
      })
      .select('id, conversation_id, sender_id, content, created_at')
      .single()

    if (sendError) {
      setError(sendError.message)
    } else {
      setContent('')
      setMessages(previous =>
        previous.some(item => item.id === data.id)
          ? previous
          : [...previous, data]
      )
    }

    setSending(false)
  }

  return (
    <section className="conversation-screen" dir="ltr">
      <header className="conversation-header">
        <button
          className="conversation-back"
          onClick={onBack}
          aria-label="Back to people"
        >
          <ArrowLeft size={21} />
        </button>

        <div className="conversation-avatar">
          {profile.avatar_url ? (
            <img src={profile.avatar_url} alt="" />
          ) : (
            <UserRound size={23} />
          )}
        </div>

        <div className="conversation-user">
          <strong>
            {profile.display_name}
            {profile.is_verified && (
              <ShieldCheck size={16} className="conversation-verified" />
            )}
          </strong>
          <span>
            {profile.username ? `@${profile.username}` : 'Shet Net user'}
          </span>
        </div>
      </header>

      <div className="conversation-messages">
        {loading ? (
          <div className="conversation-state">Loading messages...</div>
        ) : messages.length === 0 ? (
          <div className="conversation-state">
            <strong>Start your conversation</strong>
            <span>Send your first message to {profile.display_name}.</span>
          </div>
        ) : (
          messages.map(message => (
            <div
              key={message.id}
              className={`message-row ${
                message.sender_id === userId ? 'message-own' : 'message-other'
              }`}
            >
              <div className="message-bubble">
                <p>{message.content}</p>
                <time>
                  {new Date(message.created_at).toLocaleTimeString([], {
                    hour: '2-digit',
                    minute: '2-digit',
                  })}
                </time>
              </div>
            </div>
          ))
        )}

        <div ref={bottomRef} />
      </div>

      {error && <div className="conversation-error">{error}</div>}

      <form className="conversation-composer" onSubmit={sendMessage}>
        <input
          value={content}
          onChange={event => setContent(event.target.value)}
          placeholder="Write a message..."
          maxLength={5000}
          aria-label="Message"
        />
        <button
          type="submit"
          disabled={!content.trim() || sending}
          aria-label="Send message"
        >
          <Send size={19} />
        </button>
      </form>
    </section>
  )
}
