// Circle 2026 — Onboarding (3 steps)
// Optional welcome: feed → camera → upload status
// Single column, single primary action per step, dots indicator at top

function Onboarding({ onComplete }) {
  const [step, setStep] = useState(0);

  const steps = [
    {
      eyebrow: 'Welcome to circle',
      title: 'Watch the feed first.',
      sub: 'Circle opens straight into the feed. This tour is optional when you want a quick look at recording and upload status.',
      cta: 'Continue',
      visual: <OnboardingVisual1 />,
    },
    {
      eyebrow: 'Record in three taps',
      title: 'Tap. Record. Send.',
      sub: 'Your circle is always framed for you. Hold the shutter to record, release to preview.',
      cta: 'Continue',
      visual: <OnboardingVisual2 />,
    },
    {
      eyebrow: 'Stay informed',
      title: 'Know what happened.',
      sub: 'Uploads can be under review, published, or rejected. Circle keeps those states clear for the creator.',
      cta: 'Open feed',
      visual: <OnboardingVisual3 />,
    },
  ];

  const current = steps[step];

  return (
    <div className="screen is-active">
      <StatusBar />
      <div className="onb">
        <div className="onb__dots">
          {steps.map((_, i) => (
            <div
              key={i}
              className={`onb__dot${i === step ? ' is-active' : ''}`}
            />
          ))}
        </div>

        <div className="onb__visual">{current.visual}</div>

        <div className="onb__copy fade-in" key={step}>
          <div className="onb__eyebrow">{current.eyebrow}</div>
          <h1 className="onb__title">{current.title}</h1>
          <p className="onb__sub">{current.sub}</p>
        </div>

        <button
          className="btn-primary"
          onClick={() => {
            if (step < steps.length - 1) setStep(step + 1);
            else onComplete();
          }}
        >
          {current.cta}
        </button>

        {step < steps.length - 1 && (
          <div style={{ textAlign: 'center', marginTop: 8 }}>
            <button className="btn-text" onClick={onComplete}>
              Skip
            </button>
          </div>
        )}
      </div>
    </div>
  );
}

// Visual 1 — concentric circle pulse
function OnboardingVisual1() {
  return (
    <div style={{ position: 'relative', width: 240, height: 240 }}>
      {[0, 1, 2, 3].map((i) => (
        <div
          key={i}
          style={{
            position: 'absolute',
            inset: -i * 18,
            borderRadius: '50%',
            border: '1px solid rgba(255,255,255,0.08)',
            opacity: 1 - i * 0.2,
          }}
        />
      ))}
      <div
        style={{
          position: 'absolute',
          inset: 36,
          borderRadius: '50%',
          overflow: 'hidden',
          boxShadow:
            '0 20px 60px rgba(0,0,0,0.5), inset 0 0 0 0.5px rgba(255,255,255,0.14)',
        }}
      >
        <img
          src="assets/avatar-maya.jpg"
          alt=""
          style={{ width: '100%', height: '100%', objectFit: 'cover' }}
          onError={(e) => {
            e.target.style.background =
              'linear-gradient(135deg, #2a2a2e, #1a1a1e)';
            e.target.src = '';
          }}
        />
      </div>
    </div>
  );
}

// Visual 2 — "record" mock with shutter + ring
function OnboardingVisual2() {
  const [progress, setProgress] = useState(0);
  useEffect(() => {
    let f;
    let start = performance.now();
    const tick = (t) => {
      const e = ((t - start) % 3000) / 3000;
      setProgress(e);
      f = requestAnimationFrame(tick);
    };
    f = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(f);
  }, []);

  const C = 2 * Math.PI * 118;
  return (
    <div style={{ position: 'relative', width: 240, height: 240 }}>
      <svg
        width="240"
        height="240"
        style={{ position: 'absolute', inset: 0, transform: 'rotate(-90deg)' }}
      >
        <circle
          cx="120"
          cy="120"
          r="118"
          fill="none"
          stroke="rgba(255,255,255,0.1)"
          strokeWidth="2"
        />
        <circle
          cx="120"
          cy="120"
          r="118"
          fill="none"
          stroke="#FF3B30"
          strokeWidth="2.5"
          strokeLinecap="round"
          strokeDasharray={C}
          strokeDashoffset={C * (1 - progress)}
        />
      </svg>
      <div
        style={{
          position: 'absolute',
          inset: 20,
          borderRadius: '50%',
          overflow: 'hidden',
          background: 'linear-gradient(135deg, #2a2a2e, #1a1a1e)',
          boxShadow:
            '0 20px 60px rgba(0,0,0,0.5), inset 0 0 0 0.5px rgba(255,255,255,0.14)',
          display: 'grid',
          placeItems: 'center',
        }}
      >
        <img
          src="assets/avatar-maya.jpg"
          alt=""
          style={{ width: '100%', height: '100%', objectFit: 'cover' }}
          onError={(e) => {
            e.target.style.visibility = 'hidden';
          }}
        />
      </div>
    </div>
  );
}

// Visual 3 — upload status circle with state overlay
function OnboardingVisual3() {
  return (
    <div style={{ position: 'relative', width: 260, height: 260 }}>
      <div
        style={{
          position: 'absolute',
          inset: -20,
          borderRadius: '50%',
          background: 'rgba(255,255,255,0.08)',
          filter: 'blur(48px)',
          opacity: 0.55,
        }}
      />
      <div
        style={{
          position: 'absolute',
          inset: 16,
          borderRadius: '50%',
          background: 'rgba(255,255,255,0.14)',
          padding: 1.5,
        }}
      >
        <div
          style={{
            width: '100%',
            height: '100%',
            borderRadius: '50%',
            background: '#0c0c0f',
            display: 'grid',
            placeItems: 'center',
            overflow: 'hidden',
            position: 'relative',
          }}
        >
          <img
            src="assets/avatar-maya.jpg"
            alt=""
            style={{
              width: '100%',
              height: '100%',
              objectFit: 'cover',
              filter: 'saturate(1.1) hue-rotate(-8deg)',
            }}
            onError={(e) => {
              e.target.style.visibility = 'hidden';
            }}
          />
          <div
            style={{
              position: 'absolute',
              bottom: 16,
              left: 16,
              right: 16,
              padding: '8px 12px',
              borderRadius: 10,
              background: 'rgba(12,12,15,0.7)',
              backdropFilter: 'blur(12px)',
              WebkitBackdropFilter: 'blur(12px)',
              border: '0.5px solid rgba(255,255,255,0.1)',
              fontFamily: 'var(--font-ui)',
              fontSize: 11,
              color: 'var(--c-fg-1)',
              textAlign: 'left',
              display: 'flex',
              alignItems: 'center',
              gap: 6,
            }}
          >
            <Icon name="check_circle" size={13} />
            <span style={{ opacity: 0.9 }}>under review → published</span>
          </div>
        </div>
      </div>
    </div>
  );
}

Object.assign(window, { Onboarding });
