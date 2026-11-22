import { COMPOSITION_PARTS, PATTERN_TEXT, type Composition, type InteractionPattern } from "@/lib/report";

const PART_COLOR = ["var(--cmp-1)", "var(--cmp-2)", "var(--cmp-3)", "var(--cmp-4)"];
const PATTERN_ORDER: InteractionPattern[] = ["reaction", "discussion", "spread", "balanced"];

const pct = (x: number) => `${(x * 100).toFixed(x < 0.1 ? 1 : 0)}%`;

/** 互動組成：讚／回覆／轉發／引用各占全部互動的比例，加上帳號的互動型態。 */
export function CompositionView({ c }: { c: Composition }) {
  return (
    <div className="flex flex-col gap-4 rounded-xl border border-[var(--border-soft)] bg-surface p-4" data-testid="composition">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <span className="rounded-full bg-[var(--accent-soft)] px-3 py-1 text-sm font-semibold text-accent" data-testid="composition-pattern">
          {c.pattern_label}
        </span>
        <span className="text-sm text-[var(--chart-ink-2)]">{PATTERN_TEXT[c.pattern]}</span>
      </div>

      <div
        className="flex h-6 w-full gap-[2px] overflow-hidden rounded-md"
        role="img"
        aria-label={COMPOSITION_PARTS.map((p) => `${p.label} ${pct(c.share[p.key])}`).join("、")}
      >
        {COMPOSITION_PARTS.map((p, i) =>
          c.share[p.key] > 0 ? (
            <span
              key={p.key}
              title={`${p.label} ${pct(c.share[p.key])}（${c.totals[p.key].toLocaleString("zh-TW")}）`}
              className="h-full first:rounded-l-md last:rounded-r-md"
              style={{ width: `${c.share[p.key] * 100}%`, minWidth: 3, background: PART_COLOR[i] }}
            />
          ) : null,
        )}
      </div>

      <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {COMPOSITION_PARTS.map((p, i) => (
          <div key={p.key} className="flex flex-col gap-0.5">
            <dt className="flex items-center gap-1.5 text-xs text-[var(--chart-muted)]">
              <span aria-hidden className="size-2.5 rounded-full" style={{ background: PART_COLOR[i] }} />
              {p.label}
            </dt>
            <dd className="text-lg font-semibold tabular-nums">{pct(c.share[p.key])}</dd>
            <dd className="text-xs tabular-nums text-[var(--chart-muted)]">共 {c.totals[p.key].toLocaleString("zh-TW")}</dd>
          </div>
        ))}
      </dl>

      <div className="flex flex-col gap-1.5 border-t border-[var(--border-soft)] pt-3">
        <p className="text-xs text-[var(--chart-muted)]">各型態的貼文篇數（共 {c.post_count} 篇）</p>
        <ul className="flex flex-wrap gap-2 text-sm">
          {PATTERN_ORDER.map((k) => (
            <li
              key={k}
              className={`rounded-md border px-2.5 py-1 tabular-nums ${k === c.pattern ? "border-accent font-medium" : "border-[var(--border-soft)]"}`}
            >
              {PATTERN_LABEL_SHORT[k]} {c.posts_by_pattern[k] ?? 0} 篇
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}

const PATTERN_LABEL_SHORT: Record<InteractionPattern, string> = {
  reaction: "偏按讚",
  discussion: "偏討論",
  spread: "偏擴散",
  balanced: "均衡",
};
