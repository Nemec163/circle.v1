// Circle 2026 — Record
// Preserves: camera preview → record → draft → "create upload slot" → upload status
// Adds: circular viewfinder, animated ring progress, duration chooser, look preset post-sheet

function RecordScreen({ onTab, onSubmit }) {
  const [stage, setStage] = useState('preview'); // preview | recording | draft
  const [elapsed, setElapsed] = useState(0);
  const [duration, setDuration] = useState(15); // 10 | 15 | 30
  const [sheetOpen, setSheetOpen] = useState(false);
  const [preset, setPreset] = useState(null); // 'none' | 'warm' | 'mono' | 'vivid' | 'film'
  const [prompt, setPrompt] = useState('');
  const [caption, setCaption] = useState('');
  const haptic = useHaptic();
  const tickRef = useRef(null);

  useEffect(() => {
    if (stage === 'recording') {
      const start = performance.now();
      tickRef.current = setInterval(() => {
        const e = (performance.now() - start) / 1000;
        if (e >= duration) {
          setElapsed(duration);
          setStage('draft');
          setSheetOpen(true);
          haptic();
        } else {
          setElapsed(e);
        }
      }, 50);
    } else {
      clearInterval(tickRef.current);
    }
    return () => clearInterval(tickRef.current);
  }, [stage, duration, haptic]);

  const onShutter = () => {
    haptic();
    if (stage === 'preview') {
      setElapsed(0);
      setStage('recording');
    } else if (stage === 'recording') {
      setStage('draft');
      setSheetOpen(true);
    } else {
      setStage('preview');
      setElapsed(0);
    }
  };

  const ringC = 2 * Math.PI * 170;
  const fill = ringC * (1 - elapsed / duration);

  const presets = [
    { key: 'none', label: 'Original' },
    { key: 'warm', label: 'Golden' },
    { key: 'mono', label: 'Mono' },
    { key: 'vivid', label: 'Vivid' },
    { key: 'film', label: 'Film' },
  ];

  const filterCSS = {
    none: 'none',
    warm: 'saturate(1.15) hue-rotate(-8deg) brightness(1.04)',
    mono: 'grayscale(1) contrast(1.1)',
    vivid: 'saturate(1.35) contrast(1.08)',
    film: 'sepia(0.18) contrast(1.05) saturate(0.95)',
  }[preset || 'none'];

  return (
    <div className="screen is-active">
      <div className="record">
        <div className="record__bg" />

        <button
          className="record__close"
          onClick={() => onTab('feed')}
          aria-label="Close"
        >
          <Icon name="close" />
        </button>

        <div
          className={`record__timer${stage === 'recording' ? ' is-recording' : ''}`}
        >
          <span className="record__timer-dot" />
          <span style={{ fontVariantNumeric: 'tabular-nums' }}>
            {String(Math.floor(elapsed)).padStart(2, '0')}:
            {String(Math.floor((elapsed % 1) * 100)).padStart(2, '0')}
          </span>
          <span style={{ color: 'var(--c-fg-2)' }}>
            {' '}
            / 00:{String(duration).padStart(2, '0')}
          </span>
        </div>

        <div
          className={`record__viewfinder ${stage === 'recording' ? 'is-recording' : ''}`}
        >
          <svg
            className="record__ring"
            viewBox="0 0 360 360"
            width="360"
            height="360"
            style={{
              left: -20,
              top: -20,
              position: 'absolute',
              width: 360,
              height: 360,
            }}
          >
            <circle
              cx="180"
              cy="180"
              r="170"
              fill="none"
              stroke="rgba(255,255,255,0.1)"
              strokeWidth="2.5"
            />
            <circle
              cx="180"
              cy="180"
              r="170"
              fill="none"
              stroke={
                stage === 'recording' ? '#FF3B30' : 'rgba(255,255,255,0.6)'
              }
              strokeWidth="3"
              strokeLinecap="round"
              strokeDasharray={ringC}
              strokeDashoffset={stage === 'recording' ? fill : ringC}
              style={{
                transform: 'rotate(-90deg)',
                transformOrigin: 'center',
                transition: 'stroke-dashoffset 0.08s linear',
              }}
            />
          </svg>
          <div className="record__mask">
            <img
              src="https://images.unsplash.com/photo-1529333166437-7750a6dd5a70?w=900&auto=format&fit=crop"
              alt=""
              style={{
                filter: filterCSS,
                transition: 'filter 300ms var(--ease-out)',
              }}
            />
          </div>
        </div>

        <div className="record__tools">
          <button className="record-tool">
            <Icon name="cameraswitch" />
          </button>
          <button className="record-tool">
            <Icon name="bolt" />
          </button>
          <button className="record-tool">
            <Icon name="timer" />
          </button>
          <button className="record-tool">
            <Icon name="auto_fix_high" />
          </button>
        </div>

        {stage !== 'recording' && (
          <div className="record__duration">
            {[10, 15, 30].map((d) => (
              <button
                key={d}
                className={`record__duration-item${duration === d ? ' is-active' : ''}`}
                onClick={() => {
                  setDuration(d);
                  haptic();
                }}
              >
                {d}s
              </button>
            ))}
          </div>
        )}

        <div className="record__dock">
          <button className="record__side" aria-label="Library">
            <Icon name="photo_library" />
          </button>
          <button
            className="record__shutter"
            onClick={onShutter}
            aria-label="Shutter"
          >
            <div className="record__shutter-inner" />
          </button>
          <button className="record__side" aria-label="Effects">
            <Icon name="tune" />
          </button>
        </div>
      </div>

      {/* Post / compose sheet */}
      <div className={`sheet${sheetOpen ? ' is-open' : ''}`}>
        <div className="sheet__scrim" onClick={() => setSheetOpen(false)} />
        <div className="sheet__panel">
          <div className="sheet__grip" />
          <div className="sheet__header">
            <span className="sheet__title">New circle</span>
            <button className="icon-btn" onClick={() => setSheetOpen(false)}>
              <Icon name="close" />
            </button>
          </div>

          <div className="post">
            <div className="post__preview">
              <div className="post__preview-circle">
                <img
                  src="https://images.unsplash.com/photo-1529333166437-7750a6dd5a70?w=400&auto=format&fit=crop"
                  alt=""
                  style={{ filter: filterCSS }}
                />
              </div>
              <div className="post__preview-caption">
                <textarea
                  placeholder="Say something about this moment..."
                  value={caption}
                  onChange={(e) => setCaption(e.target.value)}
                  maxLength={140}
                />
                <div
                  style={{
                    fontSize: 11,
                    color: 'var(--c-fg-3)',
                    textAlign: 'right',
                  }}
                >
                  {caption.length}/140
                </div>
              </div>
            </div>

            <div className="post-ai">
              <div className="post-ai__label">
                <Icon
                  name="tune"
                  size={16}
                  style={{ color: 'var(--c-accent)' }}
                />
                <span className="post-ai__label-text">Look preset</span>
                <span className="post-ai__label-hint">
                  • pick a local preview look
                </span>
              </div>

              <div className="post-ai__prompt">
                <Icon name="edit" />
                <input
                  placeholder="Optional note for this look"
                  value={prompt}
                  onChange={(e) => setPrompt(e.target.value)}
                />
                <button className="post-ai__prompt-send" aria-label="Save note">
                  <Icon name="arrow_upward" />
                </button>
              </div>

              <div className="post-ai__presets">
                {presets.map((p) => (
                  <button
                    key={p.key}
                    className={`preset-chip${preset === p.key ? ' is-active' : ''}`}
                    onClick={() => {
                      setPreset(p.key);
                      haptic();
                    }}
                  >
                    <div
                      className="preset-chip__thumb"
                      style={{
                        backgroundImage: `url(https://images.unsplash.com/photo-1529333166437-7750a6dd5a70?w=200&auto=format&fit=crop)`,
                        backgroundSize: 'cover',
                        backgroundPosition: 'center',
                      }}
                    >
                      <div
                        style={{
                          width: '100%',
                          height: '100%',
                          filter: {
                            none: 'none',
                            warm: 'saturate(1.15) hue-rotate(-8deg) brightness(1.04)',
                            mono: 'grayscale(1) contrast(1.1)',
                            vivid: 'saturate(1.35) contrast(1.08)',
                            film: 'sepia(0.18) contrast(1.05) saturate(0.95)',
                          }[p.key],
                        }}
                      />
                    </div>
                    <span className="preset-chip__label">{p.label}</span>
                  </button>
                ))}
              </div>
            </div>

            <div>
              <div className="post-row">
                <div className="post-row__label">
                  <Icon name="public" /> Feed visibility
                </div>
                <div className="post-row__value">
                  After review <Icon name="chevron_right" />
                </div>
              </div>
              <div className="post-row">
                <div className="post-row__label">
                  <Icon name="location_on" /> Add location
                </div>
                <div className="post-row__value">
                  Off <Icon name="chevron_right" />
                </div>
              </div>
              <div className="post-row">
                <div className="post-row__label">
                  <Icon name="schedule" /> Duration
                </div>
                <div className="post-row__value">{duration}s</div>
              </div>
            </div>

            <div className="post__actions">
              <button
                className="btn-ghost"
                onClick={() => {
                  setSheetOpen(false);
                  setStage('preview');
                  setElapsed(0);
                }}
              >
                Discard
              </button>
              <button
                className="btn-primary"
                onClick={() => {
                  setSheetOpen(false);
                  onSubmit && onSubmit();
                }}
              >
                Create upload slot
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

Object.assign(window, { RecordScreen });
