type VideoDetailPageProps = {
  params: Promise<{ videoId: string }>;
};

export default async function VideoDetailPage({
  params,
}: VideoDetailPageProps) {
  const { videoId } = await params;

  return (
    <section className="page">
      <div className="page__heading">
        <div>
          <div className="page__eyebrow">Video detail</div>
          <h1 className="page__title">{videoId}</h1>
          <p className="page__description">
            This route is reserved for the canonical playback asset view,
            moderation decision history, and visibility controls.
          </p>
        </div>
      </div>
      <div className="grid">
        <article className="card">
          <strong>Visibility</strong>
          <p className="page__description">listed</p>
        </article>
        <article className="card">
          <strong>Reports attached</strong>
          <p className="page__description">2</p>
        </article>
        <article className="card">
          <strong>Last moderator action</strong>
          <p className="page__description">manual review requested</p>
        </article>
      </div>
    </section>
  );
}
