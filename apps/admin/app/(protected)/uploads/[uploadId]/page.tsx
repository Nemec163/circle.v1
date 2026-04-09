type UploadDetailPageProps = {
  params: Promise<{ uploadId: string }>;
};

export default async function UploadDetailPage({
  params,
}: UploadDetailPageProps) {
  const { uploadId } = await params;

  return (
    <section className="page">
      <div className="page__heading">
        <div>
          <div className="page__eyebrow">Upload detail</div>
          <h1 className="page__title">{uploadId}</h1>
          <p className="page__description">
            Processing status, reconciliation state, and retry hooks can land on
            this route once upload jobs are wired in.
          </p>
        </div>
      </div>
      <div className="grid">
        <article className="card">
          <strong>Status</strong>
          <p className="page__description">processing</p>
        </article>
        <article className="card">
          <strong>Provider</strong>
          <p className="page__description">Mux direct upload</p>
        </article>
        <article className="card">
          <strong>Recovery action</strong>
          <p className="page__description">reconcile-upload</p>
        </article>
      </div>
    </section>
  );
}
