const flags = [
  { name: 'uploadsEnabled', value: 'true' },
  { name: 'notificationsEnabled', value: 'true' },
  { name: 'reportingEnabled', value: 'true' },
];

export default function RuntimeConfigPage() {
  return (
    <section className="page">
      <div className="page__heading">
        <div>
          <div className="page__eyebrow">Runtime config</div>
          <h1 className="page__title">Feature and copy controls</h1>
          <p className="page__description">
            The runtime config surface stays simple: a few toggles, a moderation
            notice, and maintenance copy that the mobile app can safely consume.
          </p>
        </div>
      </div>
      <div className="grid">
        {flags.map((flag) => (
          <article className="card" key={flag.name}>
            <strong>{flag.name}</strong>
            <p className="page__description">{flag.value}</p>
          </article>
        ))}
      </div>
      <article className="card">
        <strong>Maintenance copy</strong>
        <p className="page__description">No maintenance notice set.</p>
      </article>
    </section>
  );
}
