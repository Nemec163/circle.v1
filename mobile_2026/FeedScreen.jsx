// Circle 2026 — Feed (immersive circle feed, gesture-first)
// Preserves: per-clip user + time, empty state, swipe-for-next
// Adds: right-rail actions (like, watch count), refined glass chrome, scroll hint, blurred bg of current clip

function FeedScreen({ onTab, items: propItems, onOpenProfile }) {
  const items = propItems || [
    {
      user: 'maya',
      time: '12s ago',
      src: 'https://images.unsplash.com/photo-1524504388940-b1c1722653e1?w=900&auto=format&fit=crop',
      caption: 'first light over the bridge',
      likes: 248,
      views: '1.2k',
    },
    {
      user: 'theo',
      time: '2m ago',
      src: 'https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?w=900&auto=format&fit=crop',
      caption: 'tuesday coffee thoughts',
      likes: 82,
      views: '410',
    },
    {
      user: 'ines',
      time: '18m ago',
      src: 'https://images.unsplash.com/photo-1531123897727-8f129e1688ce?w=900&auto=format&fit=crop',
      caption: 'golden hour, warm light, film grain',
      likes: 1340,
      views: '8.9k',
    },
    {
      user: 'jun',
      time: '32m ago',
      src: 'https://images.unsplash.com/photo-1544005313-94ddf0286df2?w=900&auto=format&fit=crop',
      caption: 'studio, winding down',
      likes: 96,
      views: '512',
    },
  ];
  const [idx, setIdx] = useState(0);
  const [liked, setLiked] = useState({});
  const [burst, setBurst] = useState(false);
  const lastTap = useRef(0);
  const haptic = useHaptic();
  const item = items[idx];

  const next = useCallback(() => {
    setIdx((i) => (i + 1) % items.length);
    haptic();
  }, [items.length, haptic]);
  const prev = useCallback(() => {
    setIdx((i) => (i - 1 + items.length) % items.length);
    haptic();
  }, [items.length, haptic]);

  const like = useCallback(() => {
    setLiked((l) => ({ ...l, [idx]: !l[idx] }));
    setBurst(true);
    haptic();
    setTimeout(() => setBurst(false), 700);
  }, [idx, haptic]);

  const onCircleTap = () => {
    const now = Date.now();
    if (now - lastTap.current < 280) like();
    lastTap.current = now;
  };

  // swipe handler
  const touchStart = useRef(null);
  const onTouchStart = (e) => {
    touchStart.current = e.touches[0].clientY;
  };
  const onTouchEnd = (e) => {
    if (touchStart.current == null) return;
    const d = e.changedTouches[0].clientY - touchStart.current;
    if (d < -40) next();
    else if (d > 40) prev();
    touchStart.current = null;
  };

  return (
    <div
      className="screen is-active"
      onTouchStart={onTouchStart}
      onTouchEnd={onTouchEnd}
    >
      {/* Blurred background sourced from current clip */}
      <div className="feed-bg" key={idx}>
        <img src={item.src} alt="" aria-hidden="true" />
        <div className="feed-bg__scrim" />
      </div>

      <StatusBar />

      <TopNav
        wordmark="circle"
        right={
          <IconBtn
            name="notifications"
            onClick={() => onTab('notifications')}
          />
        }
      />

      <div className="feed">
        <div className="feed-card" key={idx}>
          <div className="feed-card__header">
            <button
              className="avatar"
              style={{
                width: 40,
                height: 40,
                border: 'none',
                padding: 0,
                cursor: 'pointer',
              }}
              onClick={onOpenProfile}
            >
              <img src={item.src} alt="" />
            </button>
            <div className="feed-card__meta">
              <div className="feed-card__handle">{item.user}</div>
              <div className="feed-card__time">{item.time}</div>
            </div>
            <IconBtn name="more_horiz" />
          </div>

          <div
            className="circle-video circle-video--playing"
            onClick={onCircleTap}
            role="button"
            aria-label="Video"
          >
            <img src={item.src} alt="" />
            {burst && (
              <div className="heart-burst is-active">
                <Icon name="favorite" fill />
              </div>
            )}

            <div className="circle-actions">
              <button
                className={`circle-action${liked[idx] ? ' is-active' : ''}`}
                onClick={like}
              >
                <Icon
                  name="favorite"
                  fill={!!liked[idx]}
                  style={{ color: liked[idx] ? '#FF3B30' : 'var(--c-fg-1)' }}
                />
                <span className="circle-action__count">
                  {(item.likes + (liked[idx] ? 1 : 0)).toLocaleString()}
                </span>
              </button>
              <button className="circle-action">
                <Icon name="visibility" />
                <span className="circle-action__count">{item.views}</span>
              </button>
              <button className="circle-action">
                <Icon name="ios_share" />
              </button>
            </div>
          </div>

          <p className="feed-card__caption">{item.caption}</p>
        </div>

        <div className="feed__hint">
          <Icon name="expand_more" />
          <span>swipe for next</span>
        </div>
      </div>

      <TabBar active="feed" onChange={onTab} />
    </div>
  );
}

function FeedEmpty({ onTab }) {
  return (
    <div className="screen is-active">
      <StatusBar />
      <TopNav
        wordmark="circle"
        right={
          <IconBtn
            name="notifications"
            onClick={() => onTab('notifications')}
          />
        }
      />
      <div
        className="empty"
        style={{ paddingTop: 'calc(var(--safe-top) + var(--h-topnav) + 40px)' }}
      >
        <div className="empty__visual">
          <Icon name="videocam" />
        </div>
        <h1 className="empty__title">No circles yet</h1>
        <p className="empty__sub">
          Record your first 10-second circle. It shows up here after review.
        </p>
        <button
          className="btn-primary empty__cta"
          onClick={() => onTab('record')}
        >
          Record a circle
        </button>
      </div>
      <TabBar active="feed" onChange={onTab} />
    </div>
  );
}

Object.assign(window, { FeedScreen, FeedEmpty });
