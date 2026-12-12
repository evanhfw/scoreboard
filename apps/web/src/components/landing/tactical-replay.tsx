import styles from "./landing.module.css";

const route = "M47 88 L145 31 L226 102 L323 80 Q390 19 458 58";
const attack = [[47, 88], [96, 118], [145, 31], [177, 68], [226, 102], [286, 24], [323, 80]];
const defense = [[96, 31], [156, 98], [240, 54], [294, 110], [351, 19], [364, 83], [427, 78]];

export function TacticalReplay() {
  return (
    <svg
      aria-hidden
      viewBox="0 0 480 144"
      className="w-full rounded-2xl border border-live/20 bg-[#071b20]"
    >
      <defs>
        <pattern id="turf" width="72" height="144" patternUnits="userSpaceOnUse">
          <rect width="36" height="144" fill="#34d399" opacity=".05" />
        </pattern>
        <linearGradient id="pass" x2="100%" y2="0%">
          <stop stopColor="#34d399" />
          <stop offset=".65" stopColor="#5eead4" />
          <stop offset="1" stopColor="#c4b5fd" />
        </linearGradient>
      </defs>
      <rect width="480" height="144" fill="url(#turf)" />
      <g stroke="#93e7cf" strokeOpacity=".26" fill="none">
        <path d="M47 0V144 M454 0V144 M454 12H362V132H454 M454 42H418V102H454 M454 54H466V90H454 M362 48Q336 72 362 96" />
        <circle cx="47" cy="72" r="48" />
      </g>
      <g fill="none" stroke="url(#pass)" strokeLinecap="round">
        <path d={route} strokeDasharray="3 6" opacity=".6" strokeWidth="1.5" />
        <path className={styles.trail} d={route} pathLength="100" strokeWidth="2.5" strokeDasharray="100" />
      </g>
      {[attack, defense].map((team, i) => (
        <g key={i} fill={i ? "#38bdf8" : "#34d399"}>
          {team.map(([x, y]) => (
            <g key={x} transform={`translate(${x} ${y})`}>
              <circle r="10" opacity=".14" />
              <circle r="5" stroke="#fff" strokeOpacity=".5" />
            </g>
          ))}
        </g>
      ))}
      <circle className={styles.impact} cx="458" cy="58" r="20" fill="none" stroke="#c4b5fd" strokeWidth="2" />
      <path className={styles.ball} d={route} pathLength="100" fill="none" stroke="white" strokeWidth="8" strokeLinecap="round" strokeDasharray=".01 110" />
    </svg>
  );
}
