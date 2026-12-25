import { useState } from 'react'
import { getSupabase } from '../../lib/supabase'
import ConversationScreen from '../messages/ConversationScreen'
import type { Profile } from '../people/PeopleScreen'
import MessagesScreen from '../messages/MessagesScreen'
import {
  Home,
  MessageCircle,
  Phone,
  Radio,
  Users,
  Compass,
  Settings,
  Search,
  Moon,
  Sun,
  Menu,
  X,
  ShieldCheck,
  Video,
  Plus,
  Sparkles,
  ChevronLeft,
  LogOut,
} from 'lucide-react'
import NotificationsPanel from '../notifications/NotificationsPanel'
import '../../styles/home.css'
import ProfileScreen from '../profile/ProfileScreen'
import PeopleScreen from '../people/PeopleScreen'
import CallsScreen from '../calls/CallsScreen'
import GlobalCallOverlay from '../calls/GlobalCallOverlay'

const supabase = getSupabase()

type Props = {
  onSignOut?: () => void
  userId: string
}

const navigation = [
  { id: 'home', label: 'Home', icon: Home },
  { id: 'people', label: 'People', icon: Users },
  { id: 'messages', label: 'Messages', icon: MessageCircle },
  { id: 'calls', label: 'Calls', icon: Phone },
  { id: 'channels', label: 'Channels', icon: Radio },
  { id: 'communities', label: 'Communities', icon: Users },
  { id: 'explore', label: 'Explore', icon: Compass },
]

export default function HomeScreen({ onSignOut, userId }: Props) {
  const [active, setActive] = useState('home')
  const [selectedProfile, setSelectedProfile] = useState<Profile | null>(null)
  const [activeConversationId, setActiveConversationId] = useState<string | null>(null)
  const [conversationError, setConversationError] = useState('')
  const [openingConversation, setOpeningConversation] = useState(false)
  const [conversationReturnTo, setConversationReturnTo] = useState<'people' | 'messages'>('people')
  const [peopleReturnToMessages, setPeopleReturnToMessages] = useState(false)
  const [dark, setDark] = useState(false)
  const [menuOpen, setMenuOpen] = useState(false)


  async function openConversation(profile: Profile, returnTo: 'people' | 'messages' = 'people') {
    if (openingConversation) return

    setOpeningConversation(true)
    setConversationError('')

    try {
      const [myMemberships, theirMemberships] = await Promise.all([
        supabase
          .from('conversation_members')
          .select('conversation_id')
          .eq('user_id', userId),
        supabase
          .from('conversation_members')
          .select('conversation_id')
          .eq('user_id', profile.id),
      ])

      if (myMemberships.error) throw myMemberships.error
      if (theirMemberships.error) throw theirMemberships.error

      const myIds = new Set(
        (myMemberships.data || []).map(item => item.conversation_id)
      )
      const sharedIds = [
        ...new Set(
          (theirMemberships.data || [])
            .map(item => item.conversation_id)
            .filter(id => myIds.has(id))
        ),
      ]

      let conversationId: string | null = null

      if (sharedIds.length > 0) {
        const { data: conversations, error: conversationsError } =
          await supabase
            .from('conversations')
            .select('id')
            .in('id', sharedIds)
            .eq('is_group', false)

        if (conversationsError) throw conversationsError

        const directIds = (conversations || []).map(item => item.id)

        if (directIds.length > 0) {
          const { data: members, error: membersError } = await supabase
            .from('conversation_members')
            .select('conversation_id, user_id')
            .in('conversation_id', directIds)

          if (membersError) throw membersError

          conversationId =
            directIds.find(id => {
              const ids = (members || [])
                .filter(member => member.conversation_id === id)
                .map(member => member.user_id)

              return (
                ids.length === 2 &&
                ids.includes(userId) &&
                ids.includes(profile.id)
              )
            }) || null
        }
      }

      if (!conversationId) {
        const { data, error } = await supabase.rpc('create_conversation', {
          p_is_group: false,
          p_title: null,
          p_member_ids: [profile.id],
        })

        if (error) throw error
        conversationId = data
      }

      if (!conversationId) {
        throw new Error('Unable to open this conversation.')
      }

      setConversationReturnTo(returnTo)
      setSelectedProfile(profile)
      setActiveConversationId(conversationId)
      setActive('conversation')
    } catch (error) {
      setConversationError(
        error instanceof Error ? error.message : 'Unable to open conversation.'
      )
    } finally {
      setOpeningConversation(false)
    }
  }

  const currentPage = navigation.find(item => item.id === active)

  return (
    <div className={`home-layout ${dark ? 'dark-theme' : ''}`} dir="ltr">
      <aside className={`home-sidebar ${menuOpen ? 'sidebar-open' : ''}`}>
        <div className="home-brand">
          <div className="brand-symbol">S</div>
          <div>
            <strong>Shet Net</strong>
            <span>Connect Without Limits</span>
          </div>
          <button
            className="mobile-close"
            onClick={() => setMenuOpen(false)}
            aria-label="Close menu"
          >
            <X size={20} />
          </button>
        </div>

        <div className="sidebar-label">Main Navigation</div>
        <nav className="sidebar-navigation">
          {navigation.map(item => {
            const Icon = item.icon
            return (
              <button
                key={item.id}
                className={`nav-item ${active === item.id ? 'active' : ''}`}
                onClick={() => {
                  setActive(item.id)
                  setMenuOpen(false)
                }}
              >
                <Icon size={20} />
                <span>{item.label}</span>
                {active === item.id && <ChevronLeft size={16} />}
              </button>
            )
          })}
        </nav>

        <div className="sidebar-bottom">
          <div className="sidebar-label">Account</div>
          <button className="nav-item" onClick={() => setActive('settings')}>
            <Settings size={20} />
            <span>Settings</span>
          </button>
          <button className="nav-item" onClick={() => setDark(!dark)}>
            {dark ? <Sun size={20} /> : <Moon size={20} />}
            <span>{dark ? 'Light Mode' : 'Dark Mode'}</span>
          </button>
          {onSignOut && (
            <button className="nav-item signout-item" onClick={onSignOut}>
              <LogOut size={20} />
              <span>Sign Out</span>
            </button>
          )}
          <div className="sidebar-version">Shet Net · Version 1</div>
        </div>
      </aside>

      {menuOpen && (
        <button
          className="sidebar-overlay"
          onClick={() => setMenuOpen(false)}
          aria-label="Close menu"
        />
      )}

      <main className="home-main">
        <header className="home-header">
          <div className="header-right">
            <button
              className="icon-button mobile-menu"
              onClick={() => setMenuOpen(true)}
              aria-label="Open menu"
            >
              <Menu size={22} />
            </button>
            <div className="header-title">
              <span>Your Digital Space</span>
              <strong>{active === 'profile' ? 'Profile' : active === 'conversation' ? selectedProfile?.display_name || 'Messages' : currentPage?.label || 'Settings'}</strong>
            </div>
          </div>

          <div className="header-left">
            <label className="search-box">
              <Search size={18} />
              <input placeholder="Search Shet Net..." />
              <kbd>/</kbd>
            </label>
            <NotificationsPanel userId={userId} />
            <button className="profile-button" aria-label="Profile" onClick={() => setActive("profile")}>
              S
            </button>
          </div>
        </header>

        <GlobalCallOverlay userId={userId} />

        <div className="home-content">
          {active === 'profile' ? (
            <ProfileScreen userId={userId} onSignOut={onSignOut} />
          ) : active === 'conversation' && selectedProfile && activeConversationId ? (
            <ConversationScreen
              userId={userId}
              conversationId={activeConversationId}
              profile={selectedProfile}
              onBack={() => setActive(conversationReturnTo)}
            />
          ) : active === 'messages' ? (
            <MessagesScreen
              userId={userId}
              onOpenConversation={profile => openConversation(profile, 'messages')}
              onNewMessage={() => {
                setPeopleReturnToMessages(true)
                setActive('people')
              }}
            />
          ) : active === 'people' ? (
            <>
              {conversationError && (
                <div className="people-error">{conversationError}</div>
              )}
              <PeopleScreen
                userId={userId}
                onOpenConversation={profile => openConversation(profile, peopleReturnToMessages ? 'messages' : 'people')}
              />
              {openingConversation && (
                <div className="people-empty">
                  <p>Opening conversation...</p>
                </div>
              )}
            </>
          ) : active === 'calls' ? (
            <CallsScreen userId={userId} />
          ) : active === 'home' ? (
            <>
              <section className="welcome-banner">
                <div className="welcome-decoration decoration-one" />
                <div className="welcome-decoration decoration-two" />
                <div className="welcome-content">
                  <div className="welcome-tag">
                    <Sparkles size={15} />
                    <span>Welcome to Your Digital Community</span>
                  </div>
                  <h1>All Your Connections, in <span>One Place.</span></h1>
                  <p>
                    Connect with others, join communities, and discover
                    a new world of connection.
                  </p>
                  <button
                    className="welcome-button"
                    onClick={() => setActive('explore')}
                  >
                    Start Exploring
                    <ChevronLeft size={18} />
                  </button>
                </div>
                <div className="welcome-art">
                  <div className="art-circle">
                    <MessageCircle size={54} />
                  </div>
                  <div className="art-mini art-mini-one"><Users size={21} /></div>
                  <div className="art-mini art-mini-two"><Video size={21} /></div>
                  <div className="art-mini art-mini-three"><Radio size={21} /></div>
                </div>
              </section>

              <section className="quick-section">
                <div className="section-heading">
                  <div>
                    <h2>Get Started</h2>
                    <p>Choose what you would like to do</p>
                  </div>
                </div>

                <div className="quick-grid">
                  <button className="quick-card" onClick={() => setActive('messages')}>
                    <div className="quick-icon purple"><MessageCircle size={23} /></div>
                    <strong>Messages</strong>
                    <span>Connect with your friends</span>
                    <ChevronLeft size={17} className="quick-arrow" />
                  </button>

                  <button className="quick-card" onClick={() => setActive('calls')}>
                    <div className="quick-icon green"><Video size={23} /></div>
                    <strong>Calls</strong>
                    <span>Voice and Video</span>
                    <ChevronLeft size={17} className="quick-arrow" />
                  </button>

                  <button className="quick-card" onClick={() => setActive('channels')}>
                    <div className="quick-icon orange"><Radio size={23} /></div>
                    <strong>Channels</strong>
                    <span>Follow what matters to you</span>
                    <ChevronLeft size={17} className="quick-arrow" />
                  </button>

                  <button className="quick-card" onClick={() => setActive('communities')}>
                    <div className="quick-icon blue"><Users size={23} /></div>
                    <strong>Communities</strong>
                    <span>Be part of a community</span>
                    <ChevronLeft size={17} className="quick-arrow" />
                  </button>
                </div>
              </section>

              <section className="bottom-grid">
                <div className="content-panel">
                  <div className="panel-heading">
                    <div>
                      <h2>Your Space Is Ready</h2>
                      <p>Start building your Shet Net experience</p>
                    </div>
                    <ShieldCheck size={23} />
                  </div>

                  <div className="empty-state">
                    <div className="empty-icon"><Sparkles size={25} /></div>
                    <strong>Your Journey Starts Here!</strong>
                    <p>
                      Updates and activities will appear here as you start using the platform.
                    </p>
                  </div>
                </div>

                <div className="content-panel create-panel">
                  <div className="create-icon"><Plus size={25} /></div>
                  <h2>Discover More</h2>
                  <p>Discover channels and communities and start connecting.</p>
                  <button onClick={() => setActive('explore')}>
                    Explore Now <ChevronLeft size={17} />
                  </button>
                </div>
              </section>
            </>
          ) : (
            <section className="module-placeholder">
              <div className="module-placeholder-icon">
                {currentPage ? <currentPage.icon size={34} /> : <Settings size={34} />}
              </div>
              <h1>{currentPage?.label || 'Settings'}</h1>
              <p>This section is under development. Its features will be available soon.</p>
              <button onClick={() => setActive('home')}>
                Back to Home
              </button>
            </section>
          )}
        </div>

        <footer className="home-footer">
          <span>© {new Date().getFullYear()} Shet Net</span>
          <span>Made to Bring Us Together</span>
        </footer>
      </main>

      <nav className="mobile-bottom-nav">
        {navigation.slice(0, 5).map(item => {
          const Icon = item.icon
          return (
            <button
              key={item.id}
              className={active === item.id ? 'mobile-active' : ''}
              onClick={() => setActive(item.id)}
            >
              <Icon size={20} />
              <span>{item.label}</span>
            </button>
          )
        })}
      </nav>
    </div>
  )
}
