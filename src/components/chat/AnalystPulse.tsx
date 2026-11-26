/** The analyst's mark: a live power trace in a round window. */
const CYCLE = "l8 0 l4 -11 l6 22 l5 -16 l4 5 l21 0";

export function AnalystPulse({ busy = false, className = "size-9" }: { busy?: boolean; className?: string }) {
  return (
    <svg
      viewBox="0 0 48 48"
      aria-hidden="true"
      className={`shrink-0 ${busy ? "pulse-busy" : ""} ${className}`}
    >
      <circle cx="24" cy="24" r="23" fill="#1d1713" stroke="#ff6a13" strokeOpacity={busy ? 0.9 : 0.35} />
      <svg x="4" y="4" width="40" height="40" viewBox="4 4 40 40">
        <path
          className="pulse-trace"
          d={`M-38 24 ${CYCLE} ${CYCLE} ${CYCLE} ${CYCLE}`}
          fill="none"
          stroke="#ff6a13"
          strokeWidth="2.5"
          strokeLinejoin="round"
          strokeLinecap="round"
        />
      </svg>
    </svg>
  );
}
