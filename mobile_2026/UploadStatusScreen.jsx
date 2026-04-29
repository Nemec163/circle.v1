// Circle 2026 — Upload status (4-step march)
// Preserves: Uploading → Processing → Under review → Published
// Adds: radial ring, live step list w/ timestamps, "minimize" returns to feed

function UploadStatusScreen({ onTab, onDone }) {
  const steps = [
    {
      key: 'uploading',
      label: 'Uploading',
      sub: 'Sending your circle to circle.',
    },
    {
      key: 'processing',
      label: 'Processing',
      sub: 'Shaping the frame, encoding the clip.',
    },
    {
      key: 'review',
      label: 'Under review',
      sub: 'A human moderator is watching.',
    },
    {
      key: 'published',
      label: 'Published',
      sub: 'Your circle is live in the feed.',
    },
  ];
  const [step, setStep] = useState(0);
  const [progress, setProgress] = useState(0);

  useEffect(() => {
    if (step >= steps.length - 1) {
      setProgress(1);
      return;
    }
    const duration = 1600;
    const start = performance.now();
    const tick = () => {
      const e = Math.min(1, (performance.now() - start) / duration);
      setProgress((step + e) / (steps.length - 1));
      if (e < 1) {
        rafRef.current = requestAnimationFrame(tick);
      } else {
        setStep((s) => s + 1);
      }
    };
    const rafRef = { current: requestAnimationFrame(tick) };
    return () => cancelAnimationFrame(rafRef.current);
  }, [step]);

  const ringR = 92;
  const ringC = 2 * Math.PI * ringR;
  const current = steps[Math.min(step, steps.length - 1)];
  const done = step >= steps.length - 1;

  return (
    <div className="screen is-active">
      <StatusBar />
      <TopNav
        left={<IconBtn name="close" onClick={() => onTab('feed')} />}
        title="Upload"
        right={<IconBtn name="help_outline" />}
      />

      <div className="upload">
        <div className="upload__ring-wrap">
          <svg
            className="upload__ring"
            viewBox="0 0 200 200"
            width="200"
            height="200"
          >
            <circle
              className="upload__ring-track"
              cx="100"
              cy="100"
              r={ringR}
            />
            <circle
              className="upload__ring-fill"
              cx="100"
              cy="100"
              r={ringR}
              strokeDasharray={ringC}
              strokeDashoffset={ringC * (1 - progress)}
            />
          </svg>
          <div className="upload__thumb">
            <img
              src="https://images.unsplash.com/photo-1529333166437-7750a6dd5a70?w=400&auto=format&fit=crop"
              alt=""
            />
          </div>
        </div>

        <div className="upload__label">
          <h2 className="upload__label-title">
            {current.label}
            {!done && '...'}
          </h2>
          <p className="upload__label-sub">{current.sub}</p>
        </div>

        <div className="stack-list" style={{ width: '100%', maxWidth: 320 }}>
          {steps.map((s, i) => {
            const state =
              i < step ? 'done' : i === step ? 'current' : 'pending';
            return (
              <div
                key={s.key}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 12,
                  padding: '10px 4px',
                  opacity: state === 'pending' ? 0.4 : 1,
                  transition: 'opacity var(--dur-base) var(--ease-out)',
                }}
              >
                <div
                  style={{
                    width: 22,
                    height: 22,
                    borderRadius: '50%',
                    border:
                      state === 'done'
                        ? 'none'
                        : '1.5px solid var(--glass-border-strong)',
                    background:
                      state === 'done'
                        ? 'var(--c-fg-1)'
                        : state === 'current'
                          ? 'rgba(255,255,255,0.06)'
                          : 'transparent',
                    display: 'grid',
                    placeItems: 'center',
                    flexShrink: 0,
                  }}
                >
                  {state === 'done' && (
                    <Icon
                      name="check"
                      size={14}
                      style={{ color: 'var(--c-bg)' }}
                    />
                  )}
                  {state === 'current' && (
                    <div
                      style={{
                        width: 6,
                        height: 6,
                        borderRadius: '50%',
                        background: 'var(--c-fg-1)',
                        animation: 'pulse 1.1s ease-in-out infinite',
                      }}
                    />
                  )}
                </div>
                <div style={{ flex: 1 }}>
                  <div
                    style={{
                      fontSize: 14,
                      fontWeight: 500,
                      color:
                        state === 'pending' ? 'var(--c-fg-2)' : 'var(--c-fg-1)',
                    }}
                  >
                    {s.label}
                  </div>
                </div>
                <div
                  style={{
                    fontSize: 12,
                    color: 'var(--c-fg-3)',
                    fontVariantNumeric: 'tabular-nums',
                  }}
                >
                  {state === 'done'
                    ? '✓'
                    : state === 'current'
                      ? `${Math.round((progress * (steps.length - 1) - i) * 100)}%`
                      : ''}
                </div>
              </div>
            );
          })}
        </div>

        <button
          className={done ? 'btn-primary' : 'btn-ghost'}
          style={{ maxWidth: 320 }}
          onClick={onDone}
        >
          {done ? 'Back to feed' : 'Minimize'}
        </button>
      </div>
    </div>
  );
}

Object.assign(window, { UploadStatusScreen });
