const SCREENS = [
  ['onboarding', 'Onboarding'],
  ['feed', 'Feed'],
  ['feed-empty', 'Feed - Empty'],
  ['search', 'Search'],
  ['record', 'Record'],
  ['upload', 'Upload'],
  ['notifications', 'Activity'],
  ['profile', 'Profile'],
];

function App() {
  const [screen, setScreen] = useState(
    () => localStorage.getItem('circle-2026-screen') || 'feed',
  );
  const go = (s) => {
    setScreen(s);
    localStorage.setItem('circle-2026-screen', s);
  };

  const onTab = (t) => {
    if (t === 'feed') go('feed');
    else if (t === 'search') go('search');
    else if (t === 'record') go('record');
    else if (t === 'notifications') go('notifications');
    else if (t === 'profile') go('profile');
  };

  const currentLabel = (SCREENS.find((s) => s[0] === screen) || [])[1] || '';

  return (
    <div className="phone-stage">
      <div className="chrome">
        {SCREENS.map(([id, label]) => (
          <button
            key={id}
            className={`chrome__tab${screen === id ? ' is-active' : ''}`}
            onClick={() => go(id)}
          >
            {label}
          </button>
        ))}
      </div>

      <div className="phone" data-screen-label={currentLabel}>
        <div className="phone-screen">
          {screen === 'onboarding' && (
            <Onboarding onComplete={() => go('feed')} />
          )}
          {screen === 'feed' && (
            <FeedScreen onTab={onTab} onOpenProfile={() => go('profile')} />
          )}
          {screen === 'feed-empty' && <FeedEmpty onTab={onTab} />}
          {screen === 'search' && <SearchScreen onTab={onTab} />}
          {screen === 'record' && (
            <RecordScreen onTab={onTab} onSubmit={() => go('upload')} />
          )}
          {screen === 'upload' && (
            <UploadStatusScreen onTab={onTab} onDone={() => go('feed')} />
          )}
          {screen === 'notifications' && <NotificationsScreen onTab={onTab} />}
          {screen === 'profile' && (
            <ProfileScreen onTab={onTab} onOpenSettings={() => {}} />
          )}
        </div>
      </div>

      <div className="stage-label">circle - mobile ui kit - 2026</div>
    </div>
  );
}

ReactDOM.createRoot(document.getElementById('root')).render(<App />);
