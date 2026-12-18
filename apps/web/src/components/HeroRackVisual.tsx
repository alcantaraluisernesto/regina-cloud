const NODES = [
  { id: 'RC / 01', role: 'Compute Pool · Proposed UK/EU', bars: [0.85, 0.72, 0.94, 0.65, 0.88, 0.79] },
  { id: 'RC / 02', role: 'NVMe Storage · High IOPS', bars: [0.68, 0.9, 0.76, 0.84, 0.7, 0.92] },
  { id: 'RC / 03', role: 'Build & GPU Node · On-Demand', bars: [0.75, 0.82, 0.62, 0.91, 0.86, 0.74] },
];

export function HeroRackVisual() {
  return (
    <div
      aria-label="Conceptual Regina Cloud server rack illustration"
      className="relative rounded-xl border border-[#243049] bg-[#0B111E]/90 p-5 shadow-[0_24px_64px_rgba(0,0,0,0.45)]"
    >
      <div className="mb-4 flex items-center justify-between border-b border-[#1E293B] pb-3">
        <span className="font-mono text-xs font-semibold tracking-wider text-[#22D3EE]">
          PROPOSED RACK TOPOLOGY
        </span>
        <span className="inline-flex items-center gap-1.5 text-xs text-[#94A3B8]">
          <span className="h-2 w-2 rounded-full bg-[#10B981]" aria-hidden="true" />
          Concept preview
        </span>
      </div>

      <div className="space-y-3.5">
        {NODES.map((node) => (
          <div
            key={node.id}
            className="group flex items-center justify-between gap-4 rounded-xl border border-[#364466]/80 bg-[#111827] px-4 py-3.5 transition-colors motion-reduce:transition-none hover:border-[#6366F1]"
          >
            <div>
              <div className="font-mono text-sm font-semibold tracking-wider text-[#22D3EE]">
                {node.id}
              </div>
              <div className="mt-0.5 text-xs text-[#94A3B8]">{node.role}</div>
            </div>

            <div className="flex items-center gap-4">
              <div className="flex items-end gap-1.5" aria-hidden="true">
                {node.bars.map((height, idx) => (
                  <span
                    key={idx}
                    className="w-2 rounded-full bg-[#6366F1] transition-opacity motion-reduce:transition-none group-hover:opacity-100"
                    style={{ height: `${Math.round(14 + height * 16)}px`, opacity: 0.72 + idx * 0.04 }}
                  />
                ))}
              </div>
              <span
                className="h-2.5 w-2.5 shrink-0 rounded-full bg-[#10B981] shadow-[0_0_10px_rgba(16,185,129,0.65)]"
                aria-hidden="true"
              />
            </div>
          </div>
        ))}
      </div>

      <p className="mt-4 text-xs leading-relaxed text-[#94A3B8]">
        Illustrative hardware architecture. Final UK &amp; EU capacity will be procured based on
        early-access demand.
      </p>
    </div>
  );
}
