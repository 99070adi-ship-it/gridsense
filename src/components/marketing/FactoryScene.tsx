/** An X-ray view of a plant, drawn in SVG. Stands in for rendered stills and clips. */
const MACHINES = [
  { id: "comp", name: "Compressor 3", x: 90, y: 74, w: 70, h: 70, heat: 0.9, round: true },
  { id: "imm1", name: "Moulder 1", x: 220, y: 80, w: 130, h: 55, heat: 0.45 },
  { id: "imm2", name: "Moulder 2", x: 380, y: 80, w: 130, h: 55, heat: 0.5 },
  { id: "imm3", name: "Moulder 3", x: 540, y: 80, w: 130, h: 55, heat: 0.4 },
  { id: "cnc1", name: "CNC-05", x: 220, y: 200, w: 80, h: 70, heat: 0.35 },
  { id: "cnc2", name: "CNC-06", x: 330, y: 200, w: 80, h: 70, heat: 0.4 },
  { id: "cnc7", name: "CNC-07", x: 440, y: 200, w: 80, h: 70, heat: 0.75 },
  { id: "furnace", name: "Induction furnace", x: 640, y: 240, w: 110, h: 110, heat: 1, round: true },
  { id: "chill", name: "Chiller", x: 90, y: 252, w: 90, h: 90, heat: 0.55 },
  { id: "conv", name: "Conveyor", x: 220, y: 330, w: 330, h: 22, heat: 0.25 },
];

const AREAS = [
  { name: "UTILITIES", x: 90, y: 52 },
  { name: "INJECTION MOULDING", x: 220, y: 52 },
  { name: "CNC MACHINING", x: 220, y: 188 },
  { name: "MELT SHOP", x: 640, y: 222 },
];

const heatColour = (heat: number) =>
  `rgb(${Math.round(90 + 165 * heat)}, ${Math.round(110 - 4 * heat)}, ${Math.round(150 - 130 * heat)})`;

export function FactoryScene({
  calm = false,
  highlight,
  className,
}: {
  calm?: boolean;
  highlight?: string;
  className?: string;
}) {
  return (
    <svg
      viewBox="0 0 820 440"
      className={className}
      role="img"
      aria-label={
        calm
          ? "The plant glowing cool and even"
          : "Cutaway of a factory floor with machines glowing by energy use"
      }
    >
      <rect x="20" y="20" width="780" height="400" rx="24" fill="#17120e" stroke="#4a3d31" strokeWidth="3" />
      {[160, 300].map((y) => (
        <line
          key={y}
          x1="40"
          x2="780"
          y1={y}
          y2={y}
          stroke="#3a2f26"
          strokeDasharray="10 10"
          strokeWidth="2"
        />
      ))}
      {/* Names are left off narrow screens, where they would be too small to read. */}
      <g className="hidden sm:block" fill="#a8998a" fontSize="12" fontWeight="600" letterSpacing="2">
        {AREAS.map((area) => (
          <text key={area.name} x={area.x} y={area.y}>
            {area.name}
          </text>
        ))}
      </g>
      {MACHINES.map((m) => {
        const colour = calm ? "#4f9a72" : heatColour(m.heat);
        const props = { fill: colour, opacity: highlight && highlight !== m.id ? 0.3 : 0.92 };
        return (
          <g key={m.id} data-machine={m.id}>
            {/* The glow stays on the shape, so the name under it is crisp. */}
            <g style={{ filter: `drop-shadow(0 0 ${calm ? 8 : 6 + m.heat * 20}px ${colour})` }}>
              {m.round ? (
                <circle cx={m.x + m.w / 2} cy={m.y + m.h / 2} r={m.w / 2} {...props} />
              ) : (
                <rect x={m.x} y={m.y} width={m.w} height={m.h} rx="10" {...props} />
              )}
            </g>
            <text
              className="hidden sm:block"
              x={m.x + m.w / 2}
              y={m.y + m.h + 17}
              textAnchor="middle"
              fontSize="13"
              fill="#f6f1ea"
              opacity={highlight && highlight !== m.id ? 0.3 : 0.9}
            >
              {m.name}
            </text>
          </g>
        );
      })}
    </svg>
  );
}
