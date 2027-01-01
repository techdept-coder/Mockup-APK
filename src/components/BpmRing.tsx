/** Spark's four-point star, 32 wide and centred on 16. */
export const SPARK_STAR = 'M16 1c1.7 8.6 6.4 13.3 15 15-8.6 1.7-13.3 6.4-15 15-1.7-8.6-6.4-13.3-15-15 8.6-1.7 13.3-6.4 15-15z';

interface Props {
  /** 0 to 100. */
  value: number;
  size: number;
  text?: string;
  /** Beats like a resting heart, with Spark's star marking the score. */
  beating?: boolean;
}

/** The score as part of a circle, with its number inside. Decorative: whatever holds it says the score in words. */
export function BpmRing({ value, size, text, beating = false }: Props) {
  const turn = value * 3.6 - 90;
  return (
    <span className={`bpm-ring ${beating ? 'beating' : ''}`} style={{ width: size, height: size }} aria-hidden="true">
      {beating ? (
        <>
          <i className="bpm-wave" />
          <i className="bpm-wave second" />
        </>
      ) : null}
      <span className="bpm-ring-body">
        <svg viewBox="0 0 44 44">
          <circle className="bpm-ring-track" cx="22" cy="22" r="19.5" />
          {value > 0 ? <circle className="bpm-ring-value" cx="22" cy="22" r="19.5" transform="rotate(-90 22 22)" pathLength="100" strokeDasharray={`${value} 100`} /> : null}
          {beating ? (
            <g transform={`rotate(${turn} 22 22) translate(42.5 22) rotate(${-turn}) scale(0.38) translate(-16 -16)`}>
              <path className="bpm-star" d={SPARK_STAR} />
            </g>
          ) : null}
        </svg>
        {text ? <b>{text}</b> : null}
      </span>
    </span>
  );
}
