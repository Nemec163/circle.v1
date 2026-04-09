const queue = [
  {
    id: 'flag-201',
    reason: 'Potential nudity',
    submittedAt: '2m ago',
    priority: 'high',
  },
  {
    id: 'flag-184',
    reason: 'Violence / self-harm',
    submittedAt: '11m ago',
    priority: 'high',
  },
  {
    id: 'flag-173',
    reason: 'Spam / duplicate upload',
    submittedAt: '23m ago',
    priority: 'medium',
  },
];

export default function ModerationPage() {
  return (
    <section className="page">
      <div className="page__heading">
        <div>
          <div className="page__eyebrow">Moderation queue</div>
          <h1 className="page__title">Review the highest-risk clips first</h1>
          <p className="page__description">
            Placeholder queue wired into the protected shell. This is the first
            page to replace with live API data once the moderation routes exist.
          </p>
        </div>
      </div>
      <div className="grid">
        <article className="metric">
          <div className="metric__label">Open flags</div>
          <div className="metric__value">23</div>
        </article>
        <article className="metric">
          <div className="metric__label">Escalations due today</div>
          <div className="metric__value">4</div>
        </article>
        <article className="metric">
          <div className="metric__label">SLA under 15m</div>
          <div className="metric__value">91%</div>
        </article>
      </div>
      <section className="table">
        {queue.map((item) => (
          <article className="table__row" key={item.id}>
            <div>
              <strong>{item.id}</strong>
              <p className="auth__hint">{item.reason}</p>
            </div>
            <span className="pill">{item.priority}</span>
            <span className="auth__hint">{item.submittedAt}</span>
          </article>
        ))}
      </section>
    </section>
  );
}
