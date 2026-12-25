import { useEffect, useMemo, useRef, useState } from 'react'
import {
  Search, Plus, MessageCircle, UserRound, ShieldCheck,
  Clock, RefreshCw
} from 'lucide-react'
import { getSupabase } from '../../lib/supabase'
import type { Profile } from '../people/PeopleScreen'
import './messages.css'

type Props = {
  userId: string
  onOpenConversation: (profile: Profile) => void
  onNewMessage: () => void
}

type MessageRow = {
  id: string
  conversation_id: string
  sender_id: string
  content: string
  created_at: string
}

type InboxItem = {
  conversationId: string
  profile: Profile
  lastMessage: string
  lastMessageAt: string
}

const supabase = getSupabase()

export default function MessagesScreen({
  userId,
  onOpenConversation,
  onNewMessage,
}: Props) {
  const [items, setItems] = useState<InboxItem[]>([])
  const [query, setQuery] = useState('')
  const [loading, setLoading] = useState(true)
  const [refreshing, setRefreshing] = useState(false)
  const [error, setError] = useState('')
  const requestId = useRef(0)

  async function loadConversations(showLoader = false) {
    const currentRequest = ++requestId.current
    if (showLoader) setRefreshing(true)
    else setLoading(true)

    setError('')

    try {
      const { data: memberships, error: membershipError } = await supabase
        .from('conversation_members')
        .select('conversation_id')
        .eq('user_id', userId)

      if (membershipError) throw membershipError
      if (currentRequest !== requestId.current) return

      const conversationIds = [
        ...new Set((memberships || []).map(item => item.conversation_id))
      ]

      if (conversationIds.length === 0) {
        setItems([])
        return
      }

      const { data: conversations, error: conversationsError } = await supabase
        .from('conversations')
        .select('id, is_group')
        .in('id', conversationIds)
        .eq('is_group', false)

      if (conversationsError) throw conversationsError
      if (currentRequest !== requestId.current) return

      const directIds = (conversations || []).map(item => item.id)

      if (directIds.length === 0) {
        setItems([])
        return
      }

      const { data: members, error: membersError } = await supabase
        .from('conversation_members')
        .select('conversation_id, user_id')
        .in('conversation_id', directIds)

      if (membersError) throw membersError
      if (currentRequest !== requestId.current) return

      const otherUserIds = [
        ...new Set(
          (members || [])
            .filter(member => member.user_id !== userId)
            .map(member => member.user_id)
        )
      ]

      if (otherUserIds.length === 0) {
        setItems([])
        return
      }

      const [profilesResult, messagesResult] = await Promise.all([
        supabase
          .from('profiles')
          .select('id, username, display_name, avatar_url, is_verified')
          .in('id', otherUserIds),
        supabase
          .from('messages')
          .select('id, conversation_id, sender_id, content, created_at')
          .in('conversation_id', directIds)
          .order('created_at', { ascending: false })
          .limit(1000),
      ])

      if (profilesResult.error) throw profilesResult.error
      if (messagesResult.error) throw messagesResult.error
      if (currentRequest !== requestId.current) return

      const profileMap = new Map<string, Profile>(
        (profilesResult.data || []).map(profile => [profile.id, profile])
      )

      const latestMessages = new Map<string, MessageRow>()

      for (const message of (messagesResult.data || []) as MessageRow[]) {
        if (!latestMessages.has(message.conversation_id)) {
          latestMessages.set(message.conversation_id, message)
        }
      }

      const result: InboxItem[] = []

      for (const conversationId of directIds) {
        const conversationMembers = (members || []).filter(
          member => member.conversation_id === conversationId
        )

        if (conversationMembers.length !== 2) continue

        const otherMember = conversationMembers.find(
          member => member.user_id !== userId
        )

        if (!otherMember) continue

        const profile = profileMap.get(otherMember.user_id)
        if (!profile) continue

        const lastMessage = latestMessages.get(conversationId)
        if (!lastMessage) continue

        result.push({
          conversationId,
          profile,
          lastMessage: lastMessage.content,
          lastMessageAt: lastMessage.created_at,
        })
      }

      result.sort((a, b) => {
        return new Date(b.lastMessageAt || 0).getTime() -
          new Date(a.lastMessageAt || 0).getTime()
      })

      if (currentRequest === requestId.current) setItems(result)
    } catch (err) {
      if (currentRequest === requestId.current) {
        setError(
          err instanceof Error ? err.message : 'Unable to load messages.'
        )
      }
    } finally {
      if (currentRequest === requestId.current) {
        setLoading(false)
        setRefreshing(false)
      }
    }
  }

  useEffect(() => {
    let cancelled = false

    const runLoad = async () => {
      if (cancelled) return
      await loadConversations()
    }

    runLoad()

    const channel = supabase
      .channel(`inbox-${userId}`)
      .on(
        'postgres_changes',
        { event: 'INSERT', schema: 'public', table: 'messages' },
        () => {
          if (!cancelled) runLoad()
        }
      )
      .subscribe()

    return () => {
      cancelled = true
      requestId.current += 1
      supabase.removeChannel(channel)
    }
  }, [userId])

  const filteredItems = useMemo(() => {
    const term = query.trim().toLowerCase()
    if (!term) return items

    return items.filter(item =>
      item.profile.display_name.toLowerCase().includes(term) ||
      (item.profile.username || '').toLowerCase().includes(term) ||
      item.lastMessage.toLowerCase().includes(term)
    )
  }, [items, query])

  function formatTime(value: string) {
    if (!value) return ''
    const date = new Date(value)
    if (Number.isNaN(date.getTime())) return ''

    return new Intl.DateTimeFormat(undefined, {
      hour: '2-digit',
      minute: '2-digit',
      day: 'numeric',
      month: 'short',
    }).format(date)
  }

  return (
    <section className="messages-screen" dir="ltr">
      <div className="messages-heading">
        <div>
          <span className="messages-eyebrow">YOUR INBOX</span>
          <h1>Messages</h1>
          <p>Your conversations, all in one place.</p>
        </div>

        <button
          type="button"
          className="messages-refresh"
          onClick={() => loadConversations(true)}
          disabled={refreshing}
          aria-label="Refresh messages"
        >
          <RefreshCw size={19} className={refreshing ? 'is-refreshing' : ''} />
        </button>
      </div>

      <div className="messages-search">
        <Search size={19} />
        <input
          type="search"
          value={query}
          onChange={event => setQuery(event.target.value)}
          placeholder="Search conversations..."
          aria-label="Search conversations"
        />
      </div>

      <div className="messages-list-heading">
        <h2>Recent conversations</h2>
        <span>{filteredItems.length}</span>
      </div>

      {loading ? (
        <div className="messages-empty">
          <p>Loading conversations...</p>
        </div>
      ) : error ? (
        <div className="people-error">{error}</div>
      ) : filteredItems.length === 0 ? (
        <div className="messages-empty">
          <MessageCircle size={32} />
          <strong>
            {query.trim() ? 'No conversations found' : 'No messages yet'}
          </strong>
          <p>
            {query.trim()
              ? 'Try another name or message.'
              : 'Start a conversation with someone on Shet Net.'}
          </p>
        </div>
      ) : (
        <div className="messages-list">
          {filteredItems.map(item => (
            <button
              type="button"
              className="message-item"
              key={item.conversationId}
              onClick={() => onOpenConversation(item.profile)}
            >
              <div className="message-avatar">
                {item.profile.avatar_url ? (
                  <img src={item.profile.avatar_url} alt="" />
                ) : (
                  <UserRound size={25} />
                )}
              </div>

              <div className="message-item-content">
                <div className="message-item-top">
                  <strong>
                    {item.profile.display_name}
                    {item.profile.is_verified && (
                      <ShieldCheck size={15} className="message-verified" />
                    )}
                  </strong>
                  <span className="message-time">
                    {item.lastMessageAt ? (
                      <><Clock size={12} /> {formatTime(item.lastMessageAt)}</>
                    ) : ''}
                  </span>
                </div>

                <div className="message-item-bottom">
                  <span className="message-preview">{item.lastMessage}</span>
                  {item.profile.username && (
                    <span className="message-username">
                      @{item.profile.username}
                    </span>
                  )}
                </div>
              </div>
            </button>
          ))}
        </div>
      )}

      <button
        type="button"
        className="messages-new-button"
        onClick={onNewMessage}
        aria-label="New message"
        title="New message"
      >
        <Plus size={27} />
      </button>
    </section>
  )
}
