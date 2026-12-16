export default function Loading() {
  return (
    <div style={{ display: "grid", placeItems: "center", minHeight: 240 }}>
      <div className="spin" role="status" aria-label="Loading" />
    </div>
  );
}
