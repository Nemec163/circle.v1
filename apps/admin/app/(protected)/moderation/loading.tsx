const metricSkeletons = ['queue', 'reports', 'published', 'inventory', 'ready'];
const filterSkeletons = ['all', 'green', 'gray', 'red', 'reported', 'ready'];
const queueSkeletons = ['first', 'second', 'third'];

export default function ModerationLoading() {
  return (
    <section
      aria-busy="true"
      className="page"
      data-testid="admin.moderation.loading"
    >
      <div className="page__heading">
        <div>
          <div className="page__eyebrow">Moderation queue</div>
          <h1 className="page__title">Loading moderation work</h1>
          <p className="page__description">
            Fetching queue state, reports, feed health, and calibration metrics.
          </p>
        </div>
      </div>
      <div className="grid">
        {metricSkeletons.map((item) => (
          <article className="metric" key={item}>
            <div className="skeleton skeleton--label" />
            <div className="skeleton skeleton--metric" />
          </article>
        ))}
      </div>
      <article className="card moderationCard">
        <div className="moderationCard__header">
          <div>
            <div className="skeleton skeleton--title" />
            <div className="skeleton skeleton--text" />
          </div>
          <div className="skeleton skeleton--pill" />
        </div>
        <div className="moderationCard__actions">
          {filterSkeletons.map((item) => (
            <div className="skeleton skeleton--button" key={item} />
          ))}
        </div>
      </article>
      <section className="table">
        {queueSkeletons.map((item) => (
          <article className="card moderationCard" key={item}>
            <div className="moderationCard__summary">
              <div className="moderationCard__thumbnail">
                <div className="skeleton skeleton--thumbnail" />
              </div>
              <div className="moderationCard__body">
                <div className="moderationCard__header">
                  <div className="skeleton skeleton--title" />
                  <div className="skeleton skeleton--pill" />
                </div>
                <div className="moderationCard__details">
                  <div className="skeleton skeleton--text" />
                  <div className="skeleton skeleton--text" />
                  <div className="skeleton skeleton--text" />
                </div>
              </div>
            </div>
            <div className="moderationCard__actions">
              <div className="skeleton skeleton--button" />
              <div className="skeleton skeleton--button" />
              <div className="skeleton skeleton--button" />
            </div>
          </article>
        ))}
      </section>
    </section>
  );
}
