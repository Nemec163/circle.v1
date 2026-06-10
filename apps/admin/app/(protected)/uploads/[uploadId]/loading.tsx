const statusSkeletons = ['status', 'visibility', 'label', 'outcome', 'reports'];
const evidenceSkeletons = ['first', 'second', 'third'];

export default function UploadDetailLoading() {
  return (
    <section
      aria-busy="true"
      className="page"
      data-testid="admin.upload.loading"
    >
      <div className="page__heading">
        <div>
          <div className="page__eyebrow">Upload detail</div>
          <h1 className="page__title">Loading upload evidence</h1>
          <p className="page__description">
            Fetching lifecycle state, moderation actions, reports, and stored
            evidence.
          </p>
        </div>
      </div>
      <article className="card videoPreview">
        <div className="skeleton skeleton--title" />
        <div className="skeleton skeleton--thumbnail" />
      </article>
      <article className="card moderationCard">
        <div className="moderationCard__header">
          <div>
            <div className="skeleton skeleton--title" />
            <div className="skeleton skeleton--text" />
          </div>
          <div className="skeleton skeleton--pill" />
        </div>
        <div className="moderationCard__actions">
          <div className="skeleton skeleton--button" />
          <div className="skeleton skeleton--button" />
          <div className="skeleton skeleton--button" />
          <div className="skeleton skeleton--button" />
        </div>
      </article>
      <div className="grid">
        {statusSkeletons.map((item) => (
          <article className="card" key={item}>
            <div className="skeleton skeleton--label" />
            <div className="skeleton skeleton--text" />
          </article>
        ))}
      </div>
      <article className="card">
        <div className="skeleton skeleton--title" />
        <div className="grid">
          {evidenceSkeletons.map((item) => (
            <div className="skeleton skeleton--thumbnail" key={item} />
          ))}
        </div>
      </article>
    </section>
  );
}
