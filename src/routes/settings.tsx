import { useEffect, useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { useConvex } from "convex/react";
import { useMutation } from "@/lib/live";
import { useAuthActions } from "@convex-dev/auth/react";
import clsx from "clsx";
import { api } from "../../convex/_generated/api";
import { functionStack, hasProfile, profileLabel, profileWeights, type Profile } from "../../shared/fit";
import { CORE_FEATURES, FEATURE_BY_ID } from "../../shared/rubric";
import { RestoreShelf } from "@/components/RestoreShelf";
import { useProfile } from "@/lib/data";
import { SAMPLE } from "@/lib/sample";
import { TuningSuggestions } from "@/components/TuningSuggestions";

export const Route = createFileRoute("/settings")({ component: Settings });

const TYPES = ["INTJ", "INTP", "ENTJ", "ENTP", "INFJ", "INFP", "ENFJ", "ENFP", "ISTJ", "ISFJ", "ESTJ", "ESFJ", "ISTP", "ISFP", "ESTP", "ESFP"];
const STACKS = ["sp/sx/so", "sp/so/sx", "so/sp/sx", "so/sx/sp", "sx/sp/so", "sx/so/sp"];
const B5 = [
  ["O", "Openness"],
  ["C", "Conscientiousness"],
  ["E", "Extraversion"],
  ["A", "Agreeableness"],
  ["N", "Neuroticism"],
] as const;
const CENTRE = (n: number) => (n <= 4 && n >= 2 ? "heart" : n >= 5 && n <= 7 ? "head" : "gut");

function Settings() {
  const saved = useProfile();
  const save = useMutation(api.profile.save);
  const [p, setP] = useState<Profile | null>(saved ?? null);
  const [status, setStatus] = useState<"idle" | "saved">("idle");
  const [justSaved, setJustSaved] = useState(false);
  // Until the form is touched it follows the saved profile, so a snapshot shown first gives way to the live copy.
  const [touched, setTouched] = useState(false);
  useEffect(() => {
    if (saved && !touched) setP(saved);
  }, [saved, touched]);
  useEffect(() => {
    if (!justSaved) return;
    const t = setTimeout(() => setJustSaved(false), 2400);
    return () => clearTimeout(t);
  }, [justSaved]);
  if (!p) return <main className="mx-auto max-w-[1180px] px-4 pt-4 pb-[var(--page-end)] md:px-8"><RestoreShelf /></main>;
  // Phones float the Save pill over the form only while there is something to save (or it just saved).
  const dirty = !!saved && canon(p) !== canon(saved);
  const floating = dirty || justSaved;

  const set = (patch: Partial<Profile>) => (setP({ ...p, ...patch }), setStatus("idle"), setTouched(true));
  const wings = p.enneagram ? [((p.enneagram + 7) % 9) + 1, (p.enneagram % 9) + 1] : [];
  const stack = p.mbti ? functionStack(p.mbti) : null;
  const weights = Object.values(profileWeights(p)).sort((a, b) => Math.abs(b.weight) - Math.abs(a.weight));
  const usedB5 = !!p.bigFive && Object.keys(p.bigFive).length > 0;

  return (
    <main className="mx-auto grid max-w-[1180px] gap-10 px-4 pt-4 pb-[var(--page-end)] md:px-8 lg:grid-cols-[1fr_1.1fr]">
      <form
        // Unsaved answers must survive: the app does not reload onto a new deploy under them (src/lib/update.ts).
        data-unsaved={dirty || undefined}
        onSubmit={(e) => {
          e.preventDefault();
          // The save applies here first, so every fit is already recalculated; a refusal puts the form back to unsaved.
          save(Object.fromEntries(Object.entries(p).filter(([, v]) => v !== undefined)) as never).catch(() => setStatus("idle"));
          setStatus("saved");
          setJustSaved(true);
        }}
      >
        <h1 className="text-[26px] font-semibold tracking-[-0.02em]">Your profile</h1>
        <p className="mt-2 max-w-[56ch] text-[14.5px] text-ink-2">
          Fit is computed here, in the open: your types pick a set of preference cards, and each book's descriptive scores are weighed against them. The result is a grade from 0 to 100, where 50 is a book that is ordinary on everything you care about. Nothing about you is sent to the judges.
        </p>

        <Field label="MBTI type" hint={stack ? `Function stack ${stack.join(" · ")} (weights 1 · 0.7 · 0.3 · 0)` : undefined}>
          <div className="grid grid-cols-4 gap-1.5 sm:grid-cols-8">
            {TYPES.map((t) => (
              <Seg key={t} on={p.mbti === t} onClick={() => set({ mbti: p.mbti === t ? undefined : t })}>
                {t}
              </Seg>
            ))}
          </div>
        </Field>

        <Field label="Enneagram" hint="Core type (weight 1), wing (0.4)">
          <div className="grid grid-cols-9 gap-1.5">
            {Array.from({ length: 9 }, (_, i) => i + 1).map((n) => (
              <Seg key={n} on={p.enneagram === n} onClick={() => set({ enneagram: p.enneagram === n ? undefined : n, wing: undefined, tritype: [] })}>
                {n}
              </Seg>
            ))}
          </div>
          {p.enneagram && (
            <div className="mt-3 flex items-center gap-2 text-[13.5px]">
              <span className="text-muted">Wing</span>
              {wings.map((w) => (
                <Seg key={w} on={p.wing === w} onClick={() => set({ wing: p.wing === w ? undefined : w })}>
                  {p.enneagram}w{w}
                </Seg>
              ))}
            </div>
          )}
        </Field>

        {p.enneagram && (
          <Field label="Tritype (optional)" hint="One fix from each other centre, weight 0.25 each">
            <div className="flex flex-wrap gap-4">
              {(["gut", "heart", "head"] as const)
                .filter((c) => c !== CENTRE(p.enneagram!))
                .map((centre) => (
                  <div key={centre} className="flex items-center gap-1.5">
                    <span className="w-10 text-[12.5px] text-muted capitalize">{centre}</span>
                    {[1, 2, 3, 4, 5, 6, 7, 8, 9]
                      .filter((n) => CENTRE(n) === centre)
                      .map((n) => {
                        const on = p.tritype?.includes(n);
                        return (
                          <Seg
                            key={n}
                            on={!!on}
                            onClick={() => set({ tritype: [...(p.tritype ?? []).filter((x) => CENTRE(x) !== centre), ...(on ? [] : [n])] })}
                          >
                            {n}
                          </Seg>
                        );
                      })}
                  </div>
                ))}
            </div>
          </Field>
        )}

        <Field label="Instinctual stacking" hint="First 0.6, second 0.3">
          <div className="grid grid-cols-3 gap-1.5 sm:grid-cols-6">
            {STACKS.map((s) => (
              <Seg key={s} on={p.instincts?.join("/") === s} onClick={() => set({ instincts: p.instincts?.join("/") === s ? undefined : s.split("/") })}>
                {s}
              </Seg>
            ))}
          </div>
        </Field>

        <Field label="Big Five (optional)" hint="Only if you know your scores. Supplied traits get half of the total weight.">
          <label className="mb-3 flex items-center gap-2 text-[13.5px] text-ink-2">
            <input type="checkbox" checked={usedB5} onChange={(e) => set({ bigFive: e.target.checked ? { O: 50, C: 50, E: 50, A: 50, N: 50 } : undefined })} />I know my Big Five
            scores
          </label>
          {usedB5 &&
            B5.map(([k, label]) => (
              <label key={k} className="mb-2 grid grid-cols-[118px_1fr_32px] items-center gap-3 text-[13.5px] sm:grid-cols-[140px_1fr_36px]">
                <span className="text-ink-2">{label}</span>
                <input
                  type="range"
                  min={0}
                  max={100}
                  value={p.bigFive?.[k] ?? 50}
                  onChange={(e) => set({ bigFive: { ...p.bigFive, [k]: Number(e.target.value) } })}
                  className="h-8 accent-[var(--ink)]"
                />
                <span className="text-right text-muted tabular">{p.bigFive?.[k] ?? 50}</span>
              </label>
            ))}
        </Field>

        <Field label="Graphic harm tolerance" hint="Books scoring above this get a warning. It never changes the fit.">
          {/* Columns no narrower than their word: "Anything" needs more room than "A lot" on a 375px phone. */}
          <div className="grid grid-cols-[repeat(5,minmax(max-content,1fr))] gap-1.5">
            {["None", "Trace", "Some", "A lot", "Anything"].map((l, i) => (
              <Seg key={l} on={(p.harmTolerance ?? 3) === i} onClick={() => set({ harmTolerance: i })}>
                {l}
              </Seg>
            ))}
          </div>
        </Field>

        {/* Desk: a sticky bar along the bottom. Phones: the Save pill floats just above the dock; account actions sit at the page end. */}
        <div
          className={clsx(
            "z-10 mt-8 flex items-center gap-3 roomy:pointer-events-auto roomy:sticky roomy:bottom-0 roomy:-mx-2 roomy:bg-bg/90 roomy:px-2 roomy:py-4 roomy:backdrop-blur-sm",
            floating && "pointer-events-none sticky bottom-[calc(var(--dock-h)+12px)]",
          )}
        >
          <button className="pointer-events-auto h-11 rounded-full bg-ink px-5 text-[15px] font-medium whitespace-nowrap text-bg shadow-pop active:opacity-90 roomy:h-auto roomy:py-2.5 roomy:text-[14px]">
            Save profile
          </button>
          {status === "saved" && <span className="rounded-full bg-bg/90 px-2.5 py-1 text-[13.5px] text-pro backdrop-blur-sm roomy:bg-transparent roomy:px-0">Saved. Every fit is recalculated.</span>}
          {!SAMPLE && <AccountActions className="ml-auto hidden roomy:flex" />}
        </div>
      </form>

      <aside>
        <div className="rounded-[20px] bg-surface p-5 shadow-card sm:p-6 lg:sticky lg:top-[88px]">
          <h2 className="text-[17px] font-semibold">What the shelf thinks you like</h2>
          <p className="mt-1 text-[13px] text-muted">{profileLabel(p)} · derived from the cards below. Nudge any feature directly; your nudge replaces the cards for it.</p>
          {saved && hasProfile(saved) && (
            <TuningSuggestions
              profile={saved}
              onApplied={(feature, to) => setP((cur) => (cur ? { ...cur, overrides: { ...cur.overrides, [feature]: to } } : cur))}
            />
          )}
          {weights.length === 0 ? (
            <p className="mt-6 text-[14px] text-ink-2">Pick a type to see your weights.</p>
          ) : (
            <ul className="mt-5 space-y-3">
              {weights.map((w) => (
                <li key={w.feature} className="grid grid-cols-[1fr_auto] gap-x-3 gap-y-1">
                  <span className="text-[13.5px] font-medium">
                    {FEATURE_BY_ID[w.feature]?.label ?? w.feature}
                    {FEATURE_BY_ID[w.feature]?.module === "nonfiction_book" && <span className="ml-1.5 text-[11.5px] font-normal text-muted">non-fiction</span>}
                  </span>
                  <WeightBar w={w.weight} />
                  <span className="col-span-2 text-[12px] leading-snug text-muted">
                    {w.from
                      .filter((f) => Math.abs(f.strength) > 0)
                      .map((f) => `${f.card}: ${f.why}`)
                      .join(" · ")}
                  </span>
                </li>
              ))}
            </ul>
          )}
          <details className="mt-6 border-t border-line pt-4">
            <summary className="cursor-pointer py-1 text-[13.5px] font-medium pointer-coarse:py-2 pointer-coarse:text-[14.5px]">Nudge features directly</summary>
            <ul className="mt-3 space-y-1.5 pointer-coarse:space-y-2">
              {CORE_FEATURES.filter((f) => !f.gate).map((f) => {
                const v = p.overrides?.[f.id] ?? 0;
                // A stored 0 (set from a feedback suggestion) switches the feature off; "·" means "use the cards".
                const off = p.overrides?.[f.id] === 0;
                return (
                  <li key={f.id} className="grid grid-cols-[1fr_auto] items-center gap-3 text-[13px]">
                    <span className="text-ink-2" title={f.definition}>
                      {f.label}
                      {off && <span className="ml-1.5 text-[11.5px] text-muted">off</span>}
                    </span>
                    <span className="flex gap-1">
                      {[-2, -1, 0, 1, 2].map((n) => (
                        <button
                          key={n}
                          type="button"
                          onClick={() => {
                            const o = { ...p.overrides };
                            if (n === 0) delete o[f.id];
                            else o[f.id] = n;
                            set({ overrides: o });
                          }}
                          className={clsx(
                            "h-6 w-7 rounded-[7px] text-[12px] tabular pointer-coarse:size-8 pointer-coarse:text-[13px]",
                            v === n && !(off && n === 0) ? "bg-ink text-bg" : "bg-surface-2 text-ink-2 hover:ring-1 hover:ring-line-strong",
                          )}
                        >
                          {n > 0 ? `+${n}` : n === 0 ? "·" : n}
                        </button>
                      ))}
                    </span>
                  </li>
                );
              })}
            </ul>
          </details>
        </div>
      </aside>
      {SAMPLE ? (
        <p className="border-t border-line pt-6 text-[13.5px] text-ink-2 lg:col-span-2">
          This is an invented reader. Change anything and save: every grade is worked out again, until you reload. Export, restore and sign-in need the full app.
        </p>
      ) : (
        <>
          <RestoreShelf />
          <AccountActions className="-mt-4 flex border-t border-line pt-5 roomy:hidden" />
        </>
      )}
    </main>
  );
}

/** Order-insensitive snapshot of a profile, so a saved copy coming back from the server compares equal. */
const canon = (v: unknown) =>
  JSON.stringify(v, (_k, x) =>
    x && typeof x === "object" && !Array.isArray(x)
      ? Object.fromEntries(Object.entries(x as Record<string, unknown>).filter(([, y]) => y !== undefined).sort(([a], [b]) => a.localeCompare(b)))
      : x,
  );

function AccountActions({ className }: { className: string }) {
  const { signOut } = useAuthActions();
  const convex = useConvex();
  const [exporting, setExporting] = useState(false);
  return (
    <div className={clsx("items-center gap-1", className)}>
      <button
        type="button"
        disabled={exporting}
        onClick={async () => {
          setExporting(true);
          try {
            const data = await convex.query(api.exporter.all, {});
            const blob = new Blob([JSON.stringify(data, null, 2)], { type: "application/json" });
            const a = document.createElement("a");
            a.href = URL.createObjectURL(blob);
            a.download = `shelf-export-${new Date().toISOString().slice(0, 10)}.json`;
            a.click();
            URL.revokeObjectURL(a.href);
          } finally {
            setExporting(false);
          }
        }}
        className="rounded-full px-3 py-2 text-[13.5px] whitespace-nowrap text-muted hover:bg-surface hover:text-ink active:bg-surface disabled:opacity-60 pointer-coarse:h-11 pointer-coarse:text-[14.5px]"
        title="Downloads books, judgements, lists, boards, profile and a cover manifest as JSON"
      >
        {exporting ? "Exporting…" : "Export shelf (JSON)"}
      </button>
      <button
        type="button"
        onClick={() => void signOut()}
        className="rounded-full px-3 py-2 text-[13.5px] whitespace-nowrap text-muted hover:bg-surface hover:text-ink active:bg-surface pointer-coarse:h-11 pointer-coarse:text-[14.5px]"
      >
        Sign out
      </button>
    </div>
  );
}

function Field({ label, hint, children }: { label: string; hint?: string; children: React.ReactNode }) {
  return (
    <fieldset className="mt-8">
      <legend className="text-[14px] font-semibold">{label}</legend>
      {hint && <p className="mt-0.5 mb-3 text-[12.5px] text-muted">{hint}</p>}
      {!hint && <div className="mb-3" />}
      {children}
    </fieldset>
  );
}

function Seg({ on, onClick, children }: { on: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={on}
      className={clsx(
        "h-9 rounded-[10px] px-2 text-[13px] font-medium whitespace-nowrap transition-colors pointer-coarse:h-10 pointer-coarse:text-[14px]",
        on ? "bg-ink text-bg" : "bg-surface text-ink-2 ring-1 ring-line hover:ring-line-strong active:ring-line-strong",
      )}
    >
      {children}
    </button>
  );
}

function WeightBar({ w }: { w: number }) {
  const pct = (Math.abs(w) / 3) * 50;
  return (
    <span className="relative mt-1 block h-[7px] w-[140px] rounded-full bg-sunken" aria-label={`weight ${w.toFixed(1)}`}>
      <span className="absolute top-0 bottom-0 left-1/2 w-px bg-line-strong" />
      <span
        className={clsx("absolute top-0 bottom-0 rounded-full", w > 0 ? "bg-pro" : "bg-con")}
        style={w > 0 ? { left: "50%", width: `${pct}%` } : { right: "50%", width: `${pct}%` }}
      />
    </span>
  );
}
