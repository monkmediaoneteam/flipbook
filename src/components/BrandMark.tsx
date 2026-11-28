/** Startup Conclave 2026 logo. */
export default function BrandMark({ height = "3.2rem" }: { height?: string }) {
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      className="brand-mark"
      src="/brand/startup-conclave.png"
      alt="Startup Conclave 2026 — Innovate, Elevate, Accelerate"
      width={1400}
      height={412}
      style={{ height }}
      draggable={false}
    />
  );
}
