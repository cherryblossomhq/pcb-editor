import { applyFab, boardFab, fabIssues, FABS, forgetFab, type FabProfile } from "../model/fabs"
import { formatLength } from "../model/rules"
import { copperCount } from "../model/stack"
import type { Project } from "../model/types"
import { projectApi } from "../store/projectStore"
import { uiApi } from "../store/uiStore"
import { Button, Field } from "../ui/controls"
import { Section, useLengthUnit } from "../ui/form"

/** Apply a fab's profile as one undo step, or say why it can't be. */
function apply(fab: FabProfile, stackup?: string) {
  projectApi().commit((p) => {
    const res = applyFab(p, fab.id, { stackup })
    if ("error" in res) {
      uiApi().showNotice(res.error)
      return p
    }
    return res.project
  })
}

/**
 * The manufacturer the board is made for: picking one writes its stackup into the board and its limits into the design rules in one step, so the
 * router and Checks hold the board to what that fab makes before any part is chosen. Under it, what the board no longer matches.
 */
export function FabSection({ project }: { project: Project }) {
  const unit = useLengthUnit()
  const n = copperCount(project.board)
  const current = boardFab(project.board)
  const issues = fabIssues(project)
  const len = (v: number) => formatLength(v, unit)
  const limits = current?.fab.layers.includes(n) ? current.fab.limits(n) : null
  return (
    <Section title="Manufacturer" id="fab">
      <Field label="Made by" hint={current ? undefined : "Pick a fab to take its stackup and its limits into the board and the design rules."}>
        <select
          className="field h-8"
          aria-label="Manufacturer"
          value={current?.fab.id ?? "none"}
          onChange={(e) => {
            const fab = FABS.find((f) => f.id === e.target.value)
            if (fab) apply(fab)
            else projectApi().commit(forgetFab)
          }}
        >
          <option value="none">Not set</option>
          {FABS.map((f) => (
            <option key={f.id} value={f.id} disabled={!f.layers.includes(n)} title={f.layers.includes(n) ? undefined : `Its profile has stackups for ${f.layers.join(", ")} layers`}>
              {f.name}
            </option>
          ))}
        </select>
      </Field>
      {current && current.fab.layers.includes(n) && (
        <>
          <Field label="Stackup" hint={current.stackup?.note}>
            <select className="field h-8" aria-label="Fab stackup" value={current.stackup?.id ?? ""} onChange={(e) => apply(current.fab, e.target.value)}>
              {!current.stackup && <option value="">Not one of {current.fab.name}'s</option>}
              {current.fab.stackups(n).map((s) => (
                <option key={s.id} value={s.id}>
                  {s.id}
                  {s.thickness !== null && !s.id.includes(`${s.thickness}mm`) ? `, ${s.thickness} mm` : ""}
                </option>
              ))}
            </select>
          </Field>
          {limits && (
            <p className="text-[12px] text-ink-3" data-testid="fab-limits">
              Limits: {len(limits.minTraceWidth)} {unit} traces, {len(limits.clearance)} {unit} clearance ({len(limits.minClearance)} floor), {len(limits.minDrill)} {unit} drill, {len(limits.minViaDiameter)} {unit} via,{" "}
              {len(limits.minAnnularRing)} {unit} ring, {len(limits.edgeClearance)} {unit} from the edge.
            </p>
          )}
          <p className="text-[12px] text-ink-3">
            From {current.fab.name}'s published figures, read {current.fab.checked}:{" "}
            {current.fab.sources.map((s, i) => (
              <span key={s.url}>
                {i > 0 && ", "}
                <a className="underline hover:text-ink" href={s.url} target="_blank" rel="noreferrer">
                  {s.label}
                </a>
              </span>
            ))}
            . Check them when you order.
          </p>
        </>
      )}
      {issues.length > 0 && (
        <div className="space-y-1.5" data-testid="fab-issues">
          <ul className="space-y-1 text-[12px] text-warn">
            {issues.map((t) => (
              <li key={t}>{t}.</li>
            ))}
          </ul>
          {current && current.fab.layers.includes(n) && <Button onClick={() => apply(current.fab, current.stackup?.id)}>Apply {current.fab.name} again</Button>}
        </div>
      )}
    </Section>
  )
}
