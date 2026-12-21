import React from 'react';
import type { MuscleVolume } from '@fitness-app/shared';

// Original half silhouettes, mirrored about the centre line of each figure.
const outline =
  'M0 4 C13 4 14 20 7 27 L7 32 Q13 37 24 38 Q35 40 35 58 L40 83 Q46 91 48 110 L51 120 Q51 131 47 129 L41 120 L39 113 L29 91 L24 73 L19 91 L22 112 Q25 133 17 159 Q21 171 15 191 L13 208 L19 216 Q19 220 5 219 L4 207 L3 183 L5 161 L1 129 L0 122';
const shared: Record<string, string> = {
  'side delts': 'M27 40 Q34 42 34 58 L30 55 Z',
  forearms: 'M30 86 L39 83 Q45 94 47 110 L40 112 Z',
  calves: 'M6 163 L16 162 Q20 174 12 197 L7 193 Z',
};
const front: Record<string, string> = {
  ...shared,
  'front delts': 'M18 39 L26 40 L29 55 L24 59 Z',
  chest: 'M1 41 Q10 39 17 40 L23 60 Q15 67 1 62 Z',
  biceps: 'M25 61 L33 57 L38 81 L30 83 Z',
  abs: 'M1 66 L12 67 L10 97 L1 105 Z',
  quads: 'M2 117 L20 107 Q24 130 16 155 L7 157 Z',
};
const back: Record<string, string> = {
  ...shared,
  traps: 'M1 31 L20 39 L1 63 Z',
  'rear delts': 'M22 40 L26 40 L30 55 L15 51 Z',
  triceps: 'M24 55 L33 58 L38 81 L30 84 Z',
  lats: 'M2 65 L14 53 L23 56 L19 86 L5 96 Z',
  glutes: 'M1 103 L19 96 Q27 127 2 122 Z',
  hamstrings: 'M3 125 Q16 128 21 117 L16 157 L7 155 Z',
};

export function MuscleMap({
  items,
  selected,
  select,
  children,
}: {
  children: React.ReactNode;
  items: MuscleVolume[];
  selected: string;
  select: (muscle: string) => void;
}) {
  const byName = new Map(items.map((item) => [item.muscle, item]));
  const other = items.filter(
    (item) => !Object.hasOwn(front, item.muscle) && !Object.hasOwn(back, item.muscle),
  );
  return (
    <div className="grid gap-3">
      <div className="flex justify-center gap-4">
        {[front, back].map((regions, index) => (
          <div key={index} className="w-2/5 max-w-36 text-center text-sm">
            <svg viewBox="-54 0 108 223" aria-hidden="true" className="w-full">
              {[-1, 1].map((side) => (
                <g key={side} transform={`scale(${side} 1)`}>
                  <path
                    d={outline}
                    fill="var(--color-surface-raised)"
                    stroke="var(--color-muted)"
                    strokeWidth=".7"
                  />
                  {Object.entries(regions).map(([muscle, d]) => {
                    const item = byName.get(muscle);
                    const count = item?.hardSets ?? 0;
                    return (
                      <path
                        key={muscle}
                        d={d}
                        data-muscle={muscle}
                        fill="currentColor"
                        fillOpacity={!count ? 0.08 : count < 5 ? 0.35 : count < 10 ? 0.62 : 0.95}
                        stroke={selected === muscle ? 'currentColor' : 'var(--color-surface)'}
                        strokeWidth={selected === muscle ? 2 : 0.7}
                        className={item ? 'cursor-pointer' : ''}
                        onClick={() => item && select(muscle)}
                      />
                    );
                  })}
                </g>
              ))}
            </svg>
            {index ? 'Back' : 'Front'}
          </div>
        ))}
      </div>
      <div className="flex flex-wrap gap-3 text-xs items-center">
        Hard sets
        {['None shown', '1–4', '5–9', '10+'].map((label, i) => (
          <span className="flex items-center gap-1" key={label}>
            <i
              className="size-3 rounded-sm bg-primary"
              style={{ opacity: [0.08, 0.35, 0.62, 0.95][i] }}
            />
            {label}
          </span>
        ))}
      </div>
      {children}
      <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
        {items
          .filter((item) => !other.includes(item))
          .map((item) => (
            <button
              key={item.muscle}
              className="min-h-11 rounded-md border border-border aria-pressed:bg-primary aria-pressed:text-surface capitalize text-sm"
              aria-pressed={item.muscle === selected}
              onClick={() => select(item.muscle)}
            >
              {item.muscle} · {item.hardSets}
            </button>
          ))}
      </div>
      {other.length > 0 && (
        <div>
          <h3>Other muscles</h3>
          {other.map((item) => (
            <button
              key={item.muscle}
              className="menu-row capitalize"
              aria-pressed={item.muscle === selected}
              onClick={() => select(item.muscle)}
            >
              {item.muscle} · {item.hardSets}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
