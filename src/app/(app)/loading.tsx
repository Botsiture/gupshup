export default function Loading() {
  return (
    <div className="route-skeleton" aria-busy="true" aria-label="Loading page">
      <div className="route-skeleton-bar" />
      <div className="route-skeleton-card">
        <div className="route-skeleton-line short" />
        <div className="route-skeleton-line medium" />
        <div className="route-skeleton-media" />
        <div className="route-skeleton-line" />
        <div className="route-skeleton-line medium" />
      </div>
      <div className="route-skeleton-card">
        <div className="route-skeleton-line short" />
        <div className="route-skeleton-line medium" />
      </div>
    </div>
  );
}
