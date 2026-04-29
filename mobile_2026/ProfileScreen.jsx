// Circle 2026 — Profile
// Preserves: avatar, handle, stats, clip grid with statuses
// Adds: hero card, status tabs, circle grid with status chip, settings sheet

function ProfileScreen({ onTab, onOpenSettings }) {
  const [tab, setTab] = useState('circles');
  const clips = [
    {
      src: 'https://images.unsplash.com/photo-1524504388940-b1c1722653e1?w=400&auto=format&fit=crop',
      status: 'published',
    },
    {
      src: 'https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?w=400&auto=format&fit=crop',
      status: 'review',
    },
    {
      src: 'https://images.unsplash.com/photo-1531123897727-8f129e1688ce?w=400&auto=format&fit=crop',
      status: 'published',
    },
    {
      src: 'https://images.unsplash.com/photo-1544005313-94ddf0286df2?w=400&auto=format&fit=crop',
      status: 'published',
    },
    {
      src: 'https://images.unsplash.com/photo-1488426862026-3ee34a7d66df?w=400&auto=format&fit=crop',
      status: 'rejected',
    },
    {
      src: 'https://images.unsplash.com/photo-1502823403499-6ccfcf4fb453?w=400&auto=format&fit=crop',
      status: 'published',
    },
  ];

  const filtered =
    tab === 'pending'
      ? clips.filter((c) => c.status === 'review')
      : tab === 'published'
        ? clips.filter((c) => c.status === 'published')
        : clips;

  return (
    <div className="screen is-active">
      <StatusBar />
      <TopNav
        left={<IconBtn name="arrow_back" onClick={() => onTab('feed')} />}
        title="you"
        right={<IconBtn name="settings" onClick={onOpenSettings} />}
      />

      <div className="screen__scroll">
        <div className="profile-hero">
          <div className="profile-hero__avatar">
            <img
              src="https://images.unsplash.com/photo-1544005313-94ddf0286df2?w=300&auto=format&fit=crop"
              alt=""
            />
          </div>
          <div style={{ textAlign: 'center' }}>
            <h1 className="profile-hero__name">you</h1>
            <p className="profile-hero__handle">@you · joined april 2026</p>
          </div>
          <p className="profile-hero__bio">
            Short video without the noise. Recording moments, not content.
          </p>
        </div>

        <div className="profile-stats">
          <div className="profile-stat">
            <div className="profile-stat__value">6</div>
            <div className="profile-stat__label">Circles</div>
          </div>
          <div className="profile-stat">
            <div className="profile-stat__value">4</div>
            <div className="profile-stat__label">Published</div>
          </div>
          <div className="profile-stat">
            <div className="profile-stat__value">1</div>
            <div className="profile-stat__label">Pending</div>
          </div>
        </div>

        <div className="profile-actions">
          <button className="btn-primary" style={{ height: 44, fontSize: 14 }}>
            Edit profile
          </button>
          <button
            className="btn-ghost"
            style={{ height: 44, fontSize: 14 }}
            onClick={() => onTab('record')}
          >
            <Icon
              name="add"
              size={18}
              style={{ marginRight: 4, verticalAlign: -4 }}
            />{' '}
            New
          </button>
        </div>

        <div className="tabs">
          <button
            className={`tabs__item${tab === 'circles' ? ' is-active' : ''}`}
            onClick={() => setTab('circles')}
          >
            <Icon name="grid_view" /> Circles
          </button>
          <button
            className={`tabs__item${tab === 'pending' ? ' is-active' : ''}`}
            onClick={() => setTab('pending')}
          >
            <Icon name="hourglass_empty" /> Pending
          </button>
          <button
            className={`tabs__item${tab === 'published' ? ' is-active' : ''}`}
            onClick={() => setTab('published')}
          >
            <Icon name="check_circle" /> Published
          </button>
        </div>

        {filtered.length === 0 ? (
          <div className="empty" style={{ paddingTop: 60 }}>
            <div className="empty__visual">
              <Icon name="grid_view" />
            </div>
            <h2 className="empty__title">Nothing here yet</h2>
            <p className="empty__sub">
              Your own upload states stay visible here.
            </p>
          </div>
        ) : (
          <div className="profile-grid">
            {filtered.map((c, i) => {
              const chipColor =
                c.status === 'rejected'
                  ? '#FF6B6B'
                  : c.status === 'review'
                    ? 'var(--c-fg-2)'
                    : 'var(--c-fg-1)';
              const chipLabel =
                c.status === 'review'
                  ? 'Under review'
                  : c.status === 'rejected'
                    ? 'Rejected'
                    : 'Published';
              return (
                <div key={i} className="profile-grid__tile">
                  <img src={c.src} alt="" />
                  <div
                    style={{
                      position: 'absolute',
                      left: 6,
                      bottom: 6,
                      right: 6,
                      padding: '3px 8px',
                      borderRadius: 999,
                      background: 'rgba(10,10,12,0.7)',
                      backdropFilter: 'blur(10px)',
                      WebkitBackdropFilter: 'blur(10px)',
                      fontSize: 10,
                      fontWeight: 500,
                      color: chipColor,
                      textAlign: 'center',
                      letterSpacing: '0.02em',
                    }}
                  >
                    {chipLabel}
                  </div>
                </div>
              );
            })}
          </div>
        )}
        <div style={{ height: 'calc(var(--h-tabbar) + 20px)' }} />
      </div>

      <TabBar active="profile" onChange={onTab} />
    </div>
  );
}

function NotificationsScreen({ onTab }) {
  const groups = [
    {
      label: 'Today',
      items: [
        {
          who: 'circle',
          what: 'your upload is processing',
          time: '2m',
          system: true,
          unread: true,
        },
        {
          who: 'circle',
          what: 'your circle is under review',
          time: '14m',
          system: true,
          unread: true,
        },
        {
          who: 'circle',
          what: 'your circle is now published',
          time: '1h',
          system: true,
          unread: true,
        },
      ],
    },
    {
      label: 'Earlier',
      items: [
        {
          who: 'circle',
          what: 'your upload needs a retry',
          time: '3h',
          system: true,
        },
        {
          who: 'circle',
          what: 'push updates are ready',
          time: '6h',
          system: true,
        },
        {
          who: 'circle',
          what: 'your circle is under review',
          time: '1d',
          system: true,
        },
      ],
    },
  ];

  return (
    <div className="screen is-active">
      <StatusBar />
      <TopNav
        left={<IconBtn name="arrow_back" onClick={() => onTab('feed')} />}
        title="Activity"
        right={<IconBtn name="done_all" />}
      />
      <div
        className="screen__scroll"
        style={{ paddingTop: 'calc(var(--safe-top) + var(--h-topnav))' }}
      >
        {groups.map((g) => (
          <div key={g.label}>
            <div className="notif-group-title">{g.label}</div>
            {g.items.map((n, i) => (
              <div
                key={i}
                className={`notif-item${n.unread ? ' notif-item--unread' : ''}`}
              >
                <div className="notif-item__thumb">
                  {n.system ? (
                    <div
                      style={{
                        width: '100%',
                        height: '100%',
                        display: 'grid',
                        placeItems: 'center',
                        background: 'var(--c-fg-1)',
                        color: 'var(--c-bg)',
                      }}
                    >
                      <Icon name="check" size={22} />
                    </div>
                  ) : (
                    <img src={n.thumb} alt="" />
                  )}
                </div>
                <div className="notif-item__main">
                  <p className="notif-item__text">
                    <b>{n.who}</b> {n.what}
                  </p>
                  <div className="notif-item__time">{n.time} ago</div>
                </div>
              </div>
            ))}
          </div>
        ))}
        <div style={{ height: 'calc(var(--h-tabbar) + 40px)' }} />
      </div>
      <TabBar active="notifications" onChange={onTab} />
    </div>
  );
}

function SearchScreen({ onTab }) {
  const [q, setQ] = useState('');
  const suggestions = [
    'golden hour',
    'studio',
    'morning coffee',
    'winter light',
    'city walk',
    'skate',
  ];
  const uploads = [
    {
      title: 'Published',
      sub: 'Your circle is live in the feed',
      icon: 'check_circle',
    },
    {
      title: 'Under review',
      sub: 'Visible to you while review finishes',
      icon: 'hourglass_empty',
    },
    {
      title: 'Needs retry',
      sub: 'Saved draft can be sent again',
      icon: 'refresh',
    },
  ];

  return (
    <div className="screen is-active">
      <StatusBar />
      <div
        style={{
          position: 'absolute',
          top: 0,
          left: 0,
          right: 0,
          paddingTop: 'var(--safe-top)',
          background: 'var(--glass-nav)',
          backdropFilter: 'var(--blur-nav)',
          WebkitBackdropFilter: 'var(--blur-nav)',
          borderBottom: '0.5px solid var(--glass-border)',
          zIndex: 50,
        }}
      >
        <div
          style={{
            padding: '10px 16px 14px',
            display: 'flex',
            alignItems: 'center',
            gap: 8,
          }}
        >
          <div
            style={{
              flex: 1,
              display: 'flex',
              alignItems: 'center',
              gap: 8,
              height: 40,
              borderRadius: 999,
              background: 'var(--glass-chip)',
              border: '0.5px solid var(--glass-border)',
              padding: '0 14px',
            }}
          >
            <Icon name="search" size={18} style={{ color: 'var(--c-fg-2)' }} />
            <input
              placeholder="Search your uploads"
              value={q}
              onChange={(e) => setQ(e.target.value)}
              style={{
                flex: 1,
                background: 'transparent',
                border: 'none',
                color: 'var(--c-fg-1)',
                fontFamily: 'var(--font-ui)',
                fontSize: 14,
                outline: 'none',
              }}
            />
            {q && (
              <button
                className="icon-btn"
                style={{ width: 24, height: 24 }}
                onClick={() => setQ('')}
              >
                <Icon name="close" size={16} />
              </button>
            )}
          </div>
        </div>
      </div>

      <div
        className="screen__scroll"
        style={{
          paddingTop: 'calc(var(--safe-top) + 64px)',
          paddingBottom: 'calc(var(--h-tabbar) + 20px)',
        }}
      >
        <div style={{ padding: '4px 20px 12px' }}>
          <div className="t2-caption" style={{ marginBottom: 10 }}>
            Local prompts
          </div>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            {suggestions.map((s) => (
              <button
                key={s}
                className="btn-ghost"
                style={{
                  width: 'auto',
                  height: 34,
                  padding: '0 14px',
                  fontSize: 13,
                }}
                onClick={() => setQ(s)}
              >
                {s}
              </button>
            ))}
          </div>
        </div>

        <div style={{ padding: '16px 20px 8px' }}>
          <div className="t2-caption" style={{ marginBottom: 10 }}>
            Upload states
          </div>
        </div>
        {uploads.map((item) => (
          <button key={item.title} className="list-item">
            <div
              className="avatar"
              style={{
                width: 44,
                height: 44,
                display: 'grid',
                placeItems: 'center',
              }}
            >
              <Icon name={item.icon} />
            </div>
            <div className="list-item__main">
              <div className="list-item__title">{item.title}</div>
              <div className="list-item__sub">{item.sub}</div>
            </div>
            <div className="list-item__trail">
              <button
                className="btn-ghost"
                style={{
                  width: 'auto',
                  height: 32,
                  padding: '0 14px',
                  fontSize: 13,
                }}
              >
                Open
              </button>
            </div>
          </button>
        ))}

        <div style={{ padding: '20px 20px 8px' }}>
          <div className="t2-caption" style={{ marginBottom: 10 }}>
            Scope
          </div>
        </div>
        <div className="empty" style={{ paddingTop: 20 }}>
          <div className="empty__visual">
            <Icon name="search" />
          </div>
          <h2 className="empty__title">Local only</h2>
          <p className="empty__sub">
            Search uses this session's upload history until a real backend
            search exists.
          </p>
        </div>
      </div>

      <TabBar active="search" onChange={onTab} />
    </div>
  );
}

Object.assign(window, { ProfileScreen, NotificationsScreen, SearchScreen });
