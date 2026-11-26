/**
 * What is inside the cabinet, per machine type. An illustration, not telemetry: only the
 * motion (running, idle, stopped) follows the machine's real state.
 */
import type { ReactNode } from "react";

const METAL = "#6d625a";
const DARK = "#2a221d";
const HOT = "#ff6a13";
const COOL = "#5aa7c7";
const LIGHT = "#f6f1ea";

/** A toothed rotor, impeller or fan that turns about its own centre. */
function Rotor({
  x,
  y,
  r,
  blades = 8,
  reverse,
  colour = METAL,
}: {
  x: number;
  y: number;
  r: number;
  blades?: number;
  reverse?: boolean;
  colour?: string;
}) {
  return (
    <g transform={`translate(${x} ${y})`}>
      <circle r={r + 6} fill={DARK} />
      <g className={reverse ? "mc-spin-reverse" : "mc-spin"}>
        {Array.from({ length: blades }, (_, i) => (
          <rect
            key={i}
            x={-r * 0.12}
            y={-r}
            width={r * 0.24}
            height={r}
            rx={r * 0.1}
            fill={colour}
            transform={`rotate(${(360 / blades) * i})`}
          />
        ))}
        <circle r={r * 0.34} fill={colour} />
        <circle r={r * 0.12} fill={LIGHT} />
      </g>
    </g>
  );
}

const Pipe = ({ d, colour }: { d: string; colour: string }) => (
  <>
    <path d={d} fill="none" stroke={DARK} strokeWidth="18" strokeLinecap="round" strokeLinejoin="round" />
    <path
      d={d}
      className="mc-flow"
      fill="none"
      stroke={colour}
      strokeWidth="6"
      strokeLinecap="round"
      strokeDasharray="12 16"
    />
  </>
);

const PARTS: Record<string, { parts: string; art: ReactNode }> = {
  compressor: {
    parts: "Twin screw rotors, motor and air receiver",
    art: (
      <>
        <Pipe d="M70 190 V230 H290 V190" colour={COOL} />
        <Rotor x={130} y={110} r={56} blades={6} />
        <Rotor x={232} y={110} r={40} blades={5} reverse colour={HOT} />
        <rect x="292" y="55" width="70" height="140" rx="34" fill={METAL} />
        <rect className="mc-glow" x="312" y="80" width="30" height="10" rx="5" fill={COOL} />
      </>
    ),
  },
  furnace: {
    parts: "Induction coil around the melt crucible",
    art: (
      <>
        <path d="M120 50 L140 215 H260 L280 50 Z" fill={DARK} stroke={METAL} strokeWidth="8" />
        <path className="mc-glow" d="M132 110 L142 205 H258 L268 110 Q235 96 200 112 T132 110 Z" fill={HOT} />
        {[70, 100, 130, 160, 190].map((y, i) => (
          <ellipse
            key={y}
            className="mc-glow"
            style={{ animationDelay: `${i * 0.16}s` }}
            cx="200"
            cy={y}
            rx="108"
            ry="13"
            fill="none"
            stroke="#c9803f"
            strokeWidth="7"
          />
        ))}
        {[170, 205, 236].map((x, i) => (
          <circle
            key={x}
            className="mc-rise"
            style={{ animationDelay: `${i * 0.45}s` }}
            cx={x}
            cy="108"
            r="5"
            fill="#ffd08a"
          />
        ))}
      </>
    ),
  },
  cnc: {
    parts: "Spindle, cutting tool and workpiece on the bed",
    art: (
      <>
        <rect x="40" y="30" width="320" height="18" rx="8" fill={METAL} />
        <g className="mc-travel">
          <rect x="170" y="40" width="60" height="78" rx="10" fill={METAL} />
          <rect x="186" y="118" width="28" height="22" fill={DARK} />
          <Rotor x={200} y={156} r={17} blades={4} colour={HOT} />
        </g>
        <rect x="120" y="180" width="160" height="34" rx="4" fill="#9a8c7f" />
        <rect x="60" y="214" width="280" height="20" rx="6" fill={DARK} />
        {[0, 1, 2].map((i) => (
          <circle
            key={i}
            className="mc-rise"
            style={{ animationDelay: `${i * 0.3}s` }}
            cx={185 + i * 15}
            cy="176"
            r="3"
            fill="#ffd08a"
          />
        ))}
      </>
    ),
  },
  injection_molder: {
    parts: "Heated screw barrel feeding the mould platens",
    art: (
      <>
        <path d="M70 40 H130 L112 92 H88 Z" fill={METAL} />
        <rect x="30" y="100" width="200" height="56" rx="26" fill={DARK} />
        <path className="mc-flow" d="M48 128 H214" stroke="#d8c8b6" strokeWidth="26" strokeDasharray="8 12" />
        {[80, 128, 176].map((x, i) => (
          <rect
            key={x}
            className="mc-glow"
            style={{ animationDelay: `${i * 0.25}s` }}
            x={x}
            y="94"
            width="22"
            height="68"
            rx="6"
            fill={HOT}
            opacity="0.8"
          />
        ))}
        <rect x="236" y="62" width="40" height="132" rx="6" fill={METAL} />
        <g className="mc-press">
          <rect x="296" y="62" width="40" height="132" rx="6" fill={METAL} />
          <rect x="336" y="116" width="40" height="24" fill={DARK} />
        </g>
      </>
    ),
  },
  chiller: {
    parts: "Condenser fan, compressor and chilled-water loop",
    art: (
      <>
        <Pipe d="M40 60 H190 V110 H70 V160 H190 V215 H40" colour={COOL} />
        <Rotor x={290} y={108} r={66} blades={5} colour="#8fb9ca" />
        <rect x="240" y="200" width="100" height="36" rx="16" fill={METAL} />
      </>
    ),
  },
  pump: {
    parts: "Motor-driven impeller moving cooling water",
    art: (
      <>
        <Pipe d="M20 190 H130 V130" colour={COOL} />
        <Pipe d="M200 60 V30 H380" colour={COOL} />
        <Rotor x={180} y={130} r={66} blades={7} colour="#8fb9ca" />
        <rect x="262" y="102" width="100" height="58" rx="14" fill={METAL} />
        {[282, 300, 318, 336].map((x) => (
          <rect key={x} x={x} y="108" width="6" height="46" rx="3" fill={DARK} />
        ))}
      </>
    ),
  },
  conveyor: {
    parts: "Drive rollers carrying parts along the belt",
    art: (
      <>
        <g className="mc-carry">
          {[40, 150, 260].map((x) => (
            <rect key={x} x={x} y="92" width="52" height="44" rx="6" fill="#c9a06a" />
          ))}
        </g>
        <path className="mc-flow" d="M40 144 H360" stroke={METAL} strokeWidth="12" strokeDasharray="22 6" />
        {[60, 130, 200, 270, 340].map((x) => (
          <Rotor key={x} x={x} y={178} r={20} blades={4} />
        ))}
      </>
    ),
  },
  boiler: {
    parts: "Burner, fire tubes and steam outlet",
    art: (
      <>
        <rect x="70" y="50" width="260" height="170" rx="70" fill={DARK} stroke={METAL} strokeWidth="8" />
        <Pipe d="M110 100 H290" colour={HOT} />
        <Pipe d="M110 132 H290" colour={HOT} />
        <Pipe d="M200 50 V20 H370" colour={LIGHT} />
        {[130, 165, 200, 235, 270].map((x, i) => (
          <path
            key={x}
            className="mc-glow"
            style={{ animationDelay: `${i * 0.12}s` }}
            d={`M${x} 208 q-16 -22 0 -46 q16 24 0 46`}
            fill={HOT}
          />
        ))}
      </>
    ),
  },
};

export const partsLabel = (type: string) => (PARTS[type] ?? PARTS.pump).parts;

export function MachineInternals({ type, state }: { type: string; state: string }) {
  return (
    <svg viewBox="0 0 400 260" className={`mc-internals mc-${state} h-full w-full`} aria-hidden="true">
      {(PARTS[type] ?? PARTS.pump).art}
    </svg>
  );
}
