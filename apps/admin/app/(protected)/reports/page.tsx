const reportBuckets = [
  { label: 'Open reports', value: '18' },
  { label: 'Auto-hidden', value: '3' },
  { label: 'Awaiting moderator note', value: '5' },
];

export default function ReportsPage() {
  return (
    <section className="page">
      <div className="page__heading">
        <div>
          <div className="page__eyebrow">Reports</div>
          <h1 className="page__title">Track user-submitted incidents</h1>
          <p className="page__description">
            The reports queue lives next to moderation so operators can move
            between report context and asset review with one shell.
          </p>
        </div>
      </div>
      <div className="grid">
        {reportBuckets.map((bucket) => (
          <article className="metric" key={bucket.label}>
            <div className="metric__label">{bucket.label}</div>
            <div className="metric__value">{bucket.value}</div>
          </article>
        ))}
      </div>
      <article className="card">
        <strong>Latest incident</strong>
        <p className="page__description">
          Report <code>rep-882</code> references upload <code>upl-771</code>,
          status <strong>awaiting review</strong>, created 8 minutes ago.
        </p>
      </article>
    </section>
  );
}
