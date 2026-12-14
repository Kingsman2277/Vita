import { useState, useMemo, useEffect } from 'react'
import toast from 'react-hot-toast'
import { AppHeader, BottomSheet, Button, ColorCard, Group, SectionHeader } from '../components/ui'
import SkeletonLoader from '../components/SkeletonLoader'
import WeightChart from '../components/WeightChart'
import { useGoals } from '../hooks/useGoals'
import { useWeightLogs } from '../hooks/useWeightLogs'
import { useBodyMetrics } from '../hooks/useBodyMetrics'
import { useExpenses } from '../hooks/useExpenses'
import { useFoodLogs } from '../hooks/useFoodLogs'
import { formatCurrency, formatDate, getToday } from '../lib/helpers'
import { RATE_WINDOW_DAYS, mondayOf, parseDateLocal, toLocalISODate } from '../lib/bodyAnalysis'

// Health → Progress (redesign D × C): weight today in print, the trend in
// pen, the pace note in sage handwriting, then weigh-ins, week by week and
// measurements as ruled lists. The rate is computePace's 4-week fit only.
export default function BodyGoals() {
  const { bodyGoal, saveGoal, loading: goalLoading } = useGoals()
  const {
    logs, loading: logLoading, saveEntry, deleteEntry, latest, smoothed,
    streak, staleDays, computePace, milestones: milestonesFor,
  } = useWeightLogs()
  const { metrics, loading: metricLoading, saveEntry: saveMetric, deleteEntry: deleteMetric, latestByKey, METRIC_KEYS } = useBodyMetrics()
  const { expenses } = useExpenses()
  const { logs: foodLogs } = useFoodLogs()

  const [logModalOpen, setLogModalOpen] = useState(false)
  const [editingLog, setEditingLog] = useState(null)
  const [logForm, setLogForm] = useState({ date: getToday(), weight: '', mood: '', energy: '', note: '' })
  const [metricModalOpen, setMetricModalOpen] = useState(false)
  const [editingMetric, setEditingMetric] = useState(null)
  const [metricForm, setMetricForm] = useState({ date: getToday(), waist: '', chest: '', hips: '', body_fat: '', note: '' })
  const [goalModalOpen, setGoalModalOpen] = useState(false)
  const [goalForm, setGoalForm] = useState({ target_weight: '', target_date: '', height_ft: '', height_in: '' })

  // Prefill goal form when opening
  useEffect(() => {
    if (goalModalOpen) {
      setGoalForm({
        target_weight: bodyGoal?.data?.target_weight ? String(bodyGoal.data.target_weight) : '',
        target_date: bodyGoal?.target_date || '',
        height_ft: bodyGoal?.data?.height_ft ? String(bodyGoal.data.height_ft) : '',
        height_in: bodyGoal?.data?.height_in ? String(bodyGoal.data.height_in) : '',
      })
    }
  }, [goalModalOpen, bodyGoal])

  const target = useMemo(
    () => ({ target_weight: bodyGoal?.data?.target_weight, target_date: bodyGoal?.target_date }),
    [bodyGoal]
  )
  const pace = useMemo(() => computePace(target), [computePace, target])
  const milestones = useMemo(() => milestonesFor(target, 5), [milestonesFor, target])

  const loading = goalLoading || logLoading

  const openNewLog = () => {
    setEditingLog(null)
    setLogForm({ date: getToday(), weight: '', mood: '', energy: '', note: '' })
    setLogModalOpen(true)
  }
  const openEditLog = (log) => {
    setEditingLog(log)
    setLogForm({
      date: log.date,
      weight: String(log.weight),
      mood: log.mood != null ? String(log.mood) : '',
      energy: log.energy != null ? String(log.energy) : '',
      note: log.note || '',
    })
    setLogModalOpen(true)
  }
  const handleSaveLog = async (e) => {
    e.preventDefault()
    try {
      await saveEntry(logForm)
      toast.success('Entry saved!')
      setLogModalOpen(false)
      setEditingLog(null)
    } catch (err) { toast.error(err.message || 'Failed to save') }
  }
  const handleDeleteLog = async () => {
    if (!editingLog) return
    try {
      await deleteEntry(editingLog.id)
      toast.success('Entry deleted')
      setLogModalOpen(false)
      setEditingLog(null)
    } catch (err) {
      console.error('deleteEntry error:', err)
      toast.error(err?.message || 'Failed to delete')
    }
  }

  const openNewMetric = () => {
    setEditingMetric(null)
    setMetricForm({ date: getToday(), waist: '', chest: '', hips: '', body_fat: '', note: '' })
    setMetricModalOpen(true)
  }
  const openEditMetric = (m) => {
    setEditingMetric(m)
    setMetricForm({
      date: m.date,
      waist: m.waist != null ? String(m.waist) : '',
      chest: m.chest != null ? String(m.chest) : '',
      hips: m.hips != null ? String(m.hips) : '',
      body_fat: m.body_fat != null ? String(m.body_fat) : '',
      note: m.note || '',
    })
    setMetricModalOpen(true)
  }
  const handleSaveMetric = async (e) => {
    e.preventDefault()
    try {
      await saveMetric(metricForm)
      toast.success('Measurements saved!')
      setMetricModalOpen(false)
      setEditingMetric(null)
    } catch (err) { toast.error(err.message || 'Failed to save') }
  }
  const handleDeleteMetric = async () => {
    if (!editingMetric) return
    try {
      await deleteMetric(editingMetric.id)
      toast.success('Measurement deleted')
      setMetricModalOpen(false)
      setEditingMetric(null)
    } catch (err) {
      console.error('deleteMetric error:', err)
      toast.error(err?.message || 'Failed to delete')
    }
  }

  const handleSaveGoal = async (e) => {
    e.preventDefault()
    const tgt = Number(goalForm.target_weight)
    if (!goalForm.target_weight || Number.isNaN(tgt) || tgt <= 0) {
      toast.error('Enter a target weight')
      return
    }
    try {
      await saveGoal({
        type: 'body',
        data: {
          ...(bodyGoal?.data || {}),
          target_weight: tgt,
          // Height moved here when the Goals page was merged in; blank
          // leaves whatever was already stored.
          ...(goalForm.height_ft !== '' ? { height_ft: Number(goalForm.height_ft) || 0 } : {}),
          ...(goalForm.height_in !== '' ? { height_in: Number(goalForm.height_in) || 0 } : {})
        },
        target_date: goalForm.target_date || null,
      })
      toast.success('Goal updated!')
      setGoalModalOpen(false)
    } catch (err) {
      console.error('saveGoal error:', err)
      toast.error(err?.message || 'Failed to save')
    }
  }

  // How many weigh-ins the list shows before "Show all" (display only).
  const [showAllLogs, setShowAllLogs] = useState(false)

  if (loading) return <div className="page-container"><SkeletonLoader count={4} height="h-40" /></div>

  const targetWeight = Number(target.target_weight) || null
  const startWeight = logs[0]?.weight || null
  const currentWeight = latest?.weight || null
  const lostTotal = startWeight != null && currentWeight != null ? startWeight - currentWeight : null
  const hasMood = logs.some(l => l.mood != null)

  // The rate: only ever the 4-week fit from computePace (owner decision),
  // so this page and Vision always agree. "In 4 weeks" is the same slope
  // over 28 days, and is only said when there are 4 weeks of weigh-ins.
  const slope = pace.slopePerDay
  const perWeek = slope != null ? Math.abs(slope * 7) : null
  const perWindow = slope != null ? Math.abs(slope * RATE_WINDOW_DAYS) : null
  const fullWindow = latest && logs.length > 1 && daysApart(logs[0].date, latest.date) >= RATE_WINDOW_DAYS - 1
  let rateLine = null
  if (currentWeight != null) {
    if (slope == null) rateLine = targetWeight ? 'Log a few more weigh-ins to see your rate' : 'Set a goal to see your rate and a date'
    else if (perWeek < 0.05) rateLine = `Holding steady${fullWindow ? ' over 4 weeks' : ''} · under 0.1 lb a week`
    else if (fullWindow) rateLine = `${slope < 0 ? 'Down' : 'Up'} ${perWindow.toFixed(1)} lb in 4 weeks · about ${perWeek.toFixed(1)} lb a week`
    else rateLine = `${slope < 0 ? 'Down' : 'Up'} about ${perWeek.toFixed(1)} lb a week`
  }
  const note = paceNote(pace, targetWeight, target.target_date)
  const reached = typeof pace.label === 'string' && pace.label.startsWith('Goal reached')
  const toGo = targetWeight != null && currentWeight != null ? Math.abs(currentWeight - targetWeight) : null
  const isToday = latest?.date === getToday()

  // The measurement tile: waist if there is one, else the first measured.
  const tileKey = latestByKey.waist ? 'waist' : METRIC_KEYS.find(k => latestByKey[k])
  const tileChange = tileKey ? measurementChange(metrics, tileKey) : null

  const recentLogs = [...logs].reverse().slice(0, showAllLogs ? 30 : 6)

  return (
    <div className="page-container">
      <div>
        <AppHeader caption="Health" title="Progress" />
        <p className="text-[14px] text-muted mt-2">
          Rate uses your last 4 weeks{logs.length > 0 ? ` · ${logs.length} weigh-in${logs.length === 1 ? '' : 's'}` : ''}
        </p>
      </div>

      {/* Weight today, the line in pen, and the pace note; the tiles beside it */}
      <div className="flex flex-col gap-6 md:grid md:grid-cols-[3fr_2fr] md:items-start md:gap-8">
        <section aria-label="Weight">
          {currentWeight == null ? (
            <div className="py-2">
              <p className="nb-kicker text-muted">Weight today</p>
              <p className="nb-hand text-[32px] mt-2">no weigh-ins yet</p>
              <p className="text-[15px] text-muted mt-1 max-w-[34ch]">Log your first weight to start seeing your trend and pace.</p>
              <Button size="md" className="mt-4" onClick={openNewLog}>Log a weight</Button>
            </div>
          ) : (
            <>
              <p className="nb-kicker text-muted">
                {isToday ? 'Weight today' : `Last weigh-in · ${formatDate(latest.date)}`}
              </p>
              <p className="nb-figure text-[64px] text-fg mt-1.5">
                {currentWeight.toFixed(1)}
                <span className="text-[22px] tracking-normal font-bold text-muted ml-1.5">lb</span>
              </p>
              {rateLine && <p className="text-[15px] font-semibold text-fg-2 mt-2">{rateLine}</p>}
              <div className="mt-4 -ml-1">
                <WeightChart
                  smoothed={smoothed}
                  milestones={milestones}
                  targetWeight={targetWeight}
                  projectedDate={pace.projectedDate}
                  showMood={hasMood}
                  logs={logs}
                />
              </div>
              {note && <p className={`nb-hand text-[23px] mt-1 ${note.cls}`}>{note.text}</p>}
              {milestones.length > 0 && (
                <div className="flex flex-wrap items-center gap-2 mt-3">
                  <span className="nb-hand text-[20px] text-sage">milestones</span>
                  {milestones.map(m => (
                    <span key={`${m.weight}-${m.date}`} className="rounded-full border-[1.4px] border-sage px-2.5 py-1 text-[13px] font-bold text-sage tabular-nums whitespace-nowrap">
                      {m.weight} lb · {dayLabel(m.date)}
                    </span>
                  ))}
                </div>
              )}
            </>
          )}
        </section>

        <div className="grid grid-cols-2 gap-3 md:grid-cols-1 md:gap-6 md:pt-3">
          <ColorCard
            as="button"
            type="button"
            tone="sage"
            tilt={-1.2}
            tapeX="32%"
            tapeTilt={3}
            onClick={() => setGoalModalOpen(true)}
            aria-label={targetWeight ? `Edit body goal: ${targetWeight} lb${target.target_date ? ` by ${dayLabel(target.target_date)}` : ''}` : 'Set a body goal'}
            className="!p-4 min-h-[128px]"
          >
            <span className="flex items-center justify-between gap-2">
              <span className="text-[13px] font-bold">{targetWeight && !reached && toGo != null ? 'To go' : 'Body goal'}</span>
              <PencilIcon />
            </span>
            {targetWeight ? (
              reached ? (
                <>
                  <span className="block nb-figure text-[38px] mt-1.5">{targetWeight}<span className="text-[16px] tracking-normal ml-1">lb</span></span>
                  <span className="block nb-hand text-[22px] text-inherit mt-1">reached, nice work</span>
                </>
              ) : (
                <>
                  <span className="block nb-figure text-[38px] mt-1.5 tabular-nums">
                    {toGo != null ? toGo.toFixed(1) : targetWeight}<span className="text-[16px] tracking-normal ml-1">lb</span>
                  </span>
                  <span className="block text-[13.5px] font-semibold mt-1">
                    {toGo != null ? `to ${targetWeight}` : 'target'}{target.target_date ? ` by ${dayLabel(target.target_date)}` : ''}
                  </span>
                </>
              )
            ) : (
              <>
                <span className="block nb-hand text-[30px] text-inherit mt-1">set a goal</span>
                <span className="block text-[13.5px] font-semibold mt-1">a weight and a date</span>
              </>
            )}
          </ColorCard>

          <ColorCard
            as="button"
            type="button"
            tone="paper"
            tilt={1.2}
            tapeX="68%"
            tapeTilt={-4}
            onClick={openNewMetric}
            aria-label={tileKey ? `Log measurements. Latest ${METRIC_NAME[tileKey].toLowerCase()} ${latestByKey[tileKey].value}${METRIC_UNIT[tileKey]}` : 'Log measurements'}
            className="!p-4 min-h-[128px]"
          >
            <span className="flex items-center justify-between gap-2">
              <span className="text-[13px] font-bold text-fg">{tileKey ? METRIC_NAME[tileKey] : 'Measurements'}</span>
              <span className="text-[15px] font-bold text-accent" aria-hidden="true">+</span>
            </span>
            {tileKey ? (
              <>
                <span className="block nb-figure text-[38px] text-fg mt-1.5 tabular-nums">
                  {latestByKey[tileKey].value}<span className="text-[16px] tracking-normal ml-1">{tileKey === 'body_fat' ? '%' : 'in'}</span>
                </span>
                <span className="block text-[13.5px] text-muted mt-1 tabular-nums">
                  {tileChange
                    ? `${tileChange.diff < 0 ? '−' : tileChange.diff > 0 ? '+' : '±'}${Math.abs(tileChange.diff).toFixed(1)} since ${dayLabel(tileChange.since)}`
                    : dayLabel(latestByKey[tileKey].date)}
                </span>
              </>
            ) : (
              <>
                <span className="block nb-hand text-[26px] mt-1">add your waist</span>
                <span className="block text-[13.5px] text-muted mt-1">progress beyond the scale</span>
              </>
            )}
          </ColorCard>
        </div>
      </div>

      {/* Weigh-ins and the week-by-week notes */}
      <div className="flex flex-col gap-8 md:grid md:grid-cols-2 md:items-start md:gap-8">
        <section className="flex flex-col">
          <SectionHeader title="Weigh-ins" action={{ label: '+ Log', onClick: openNewLog }} />
          {logs.length === 0 ? (
            <div className="py-6 text-center">
              <p className="nb-hand text-[26px]">nothing logged yet</p>
              <p className="text-[14.5px] text-muted mt-1 max-w-[34ch] mx-auto">Your weigh-ins will line up here, newest first.</p>
            </div>
          ) : (
            <>
              <p className="text-[13.5px] text-muted mt-1.5 tabular-nums">
                {streak}-day streak
                {lostTotal != null && Math.abs(lostTotal) >= 0.05 && ` · ${lostTotal > 0 ? 'down' : 'up'} ${Math.abs(lostTotal).toFixed(1)} lb since ${dayLabel(logs[0].date)}`}
              </p>
              {staleDays != null && staleDays >= 3 && (
                <p className="nb-hand text-[21px] text-accent mt-1">last weigh-in was {staleDays} days ago</p>
              )}
              <Group className="mt-1">
                {recentLogs.map(l => {
                  const idx = logs.indexOf(l)
                  const prev = idx > 0 ? logs[idx - 1] : null
                  const delta = prev ? l.weight - prev.weight : null
                  const extra = [
                    delta == null ? null : Math.abs(delta) < 0.05 ? 'same as before' : `${delta < 0 ? 'down' : 'up'} ${Math.abs(delta).toFixed(1)}`,
                    l.mood != null ? `mood ${l.mood}/5` : null,
                    l.energy != null ? `energy ${l.energy}/5` : null,
                    l.note || null,
                  ].filter(Boolean).join(' · ')
                  return (
                    <button
                      key={l.id}
                      type="button"
                      onClick={() => openEditLog(l)}
                      aria-label={`${formatDate(l.date)}: ${l.weight.toFixed(1)} lb. Edit entry`}
                      className="w-full min-h-[56px] flex items-center gap-3 py-3 text-left active:bg-card-2/60"
                    >
                      <span
                        aria-hidden="true"
                        className={`w-2.5 h-2.5 shrink-0 rounded-full ${l === latest ? 'bg-sage-fill' : 'border-[1.4px] border-pen-soft'}`}
                      />
                      <span className="min-w-0 flex-1">
                        <span className="block text-[16px] font-semibold text-fg">{formatDate(l.date)}</span>
                        {extra && <span className="block text-[13.5px] text-muted mt-0.5 truncate tabular-nums">{extra}</span>}
                      </span>
                      <span className="shrink-0 text-[16px] font-bold text-fg tabular-nums">{l.weight.toFixed(1)} lb</span>
                    </button>
                  )
                })}
              </Group>
              {logs.length > 6 && (
                <button
                  type="button"
                  onClick={() => setShowAllLogs(v => !v)}
                  aria-expanded={showAllLogs}
                  className="self-start min-h-11 mt-1 text-[15px] font-bold text-accent"
                >
                  {showAllLogs ? 'Show fewer' : `Show all ${Math.min(30, logs.length)}`}
                </button>
              )}
              {showAllLogs && logs.length > 30 && (
                <p className="text-[13px] text-muted">Showing the most recent 30 of {logs.length}</p>
              )}
            </>
          )}
        </section>

        <WeeklyInsights logs={logs} expenses={expenses} foodLogs={foodLogs} />
      </div>

      {/* Body measurements */}
      <section className="flex flex-col">
        <SectionHeader title="Measurements" action={{ label: '+ Add', onClick: openNewMetric }} />
        {metricLoading ? (
          <SkeletonLoader count={1} height="h-24" />
        ) : METRIC_KEYS.every(k => !latestByKey[k]) ? (
          <div className="py-6 text-center">
            <p className="nb-hand text-[26px]">no measurements yet</p>
            <p className="text-[14.5px] text-muted mt-1 max-w-[36ch] mx-auto">
              Track waist, chest, hips and body fat to see progress beyond the scale.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-4 gap-2 py-3.5 border-b border-divider">
            {METRIC_KEYS.map(k => {
              const latest = latestByKey[k]
              return (
                <div key={k} className="min-w-0">
                  <p className="text-[12.5px] font-semibold text-muted truncate">{METRIC_NAME[k]}</p>
                  <p className="nb-figure text-[26px] text-fg mt-1 tabular-nums">
                    {latest ? latest.value : <span className="text-[20px] text-muted-2 font-bold">—</span>}
                    {latest && <span className="text-[13px] tracking-normal font-bold text-muted ml-0.5">{k === 'body_fat' ? '%' : 'in'}</span>}
                  </p>
                  {latest && <p className="text-[12px] text-muted mt-1 truncate">{dayLabel(latest.date)}</p>}
                </div>
              )
            })}
          </div>
        )}
        {metrics.length > 0 && (
          <details className="group">
            <summary className="min-h-11 flex items-center gap-2 text-[15px] font-bold text-accent cursor-pointer list-none [&::-webkit-details-marker]:hidden">
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.6} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"
                className="motion-safe:transition-transform group-open:rotate-90">
                <path d="M9 18l6-6-6-6" />
              </svg>
              History · {metrics.length} entr{metrics.length === 1 ? 'y' : 'ies'}
            </summary>
            <Group>
              {[...metrics].reverse().map(m => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => openEditMetric(m)}
                  aria-label={`Measurements on ${formatDate(m.date)}. Edit`}
                  className="w-full min-h-[52px] flex items-center justify-between gap-3 py-3 text-left active:bg-card-2/60"
                >
                  <span className="min-w-0">
                    <span className="block text-[15.5px] font-semibold text-fg">{formatDate(m.date)}</span>
                    {m.note && <span className="block text-[13px] text-muted mt-0.5 truncate">{m.note}</span>}
                  </span>
                  <span className="shrink-0 text-right text-[14.5px] text-fg-2 tabular-nums">
                    {METRIC_KEYS.filter(k => m[k] != null).map(k => `${METRIC_SHORT[k]} ${m[k]}${METRIC_UNIT[k]}`).join(' · ')}
                  </span>
                </button>
              ))}
            </Group>
          </details>
        )}
      </section>

      {/* Weight entry sheet */}
      <BottomSheet
        open={logModalOpen}
        onClose={() => { setLogModalOpen(false); setEditingLog(null) }}
        title={editingLog ? 'Edit weigh-in' : 'Log weight'}
      >
        <form onSubmit={handleSaveLog} className="flex flex-col gap-5">
          <Field label="Weight (lb)" id="wl-weight">
            <input id="wl-weight" type="number" inputMode="decimal" step="0.1" min="0" value={logForm.weight} onChange={e => setLogForm(f => ({ ...f, weight: e.target.value }))} className={`${LINE_INPUT} !text-[34px] font-extrabold tabular-nums`} required autoFocus placeholder="0.0" />
          </Field>
          <Field label="Date" id="wl-date">
            <input id="wl-date" type="date" value={logForm.date} onChange={e => setLogForm(f => ({ ...f, date: e.target.value }))} className={`${LINE_INPUT} disabled:opacity-60`} required disabled={!!editingLog} />
          </Field>
          <RatingPicker id="wl-mood" label="Mood (1–5)" value={logForm.mood} onChange={v => setLogForm(f => ({ ...f, mood: v }))} />
          <RatingPicker id="wl-energy" label="Energy (1–5)" value={logForm.energy} onChange={v => setLogForm(f => ({ ...f, energy: v }))} />
          <Field label="Note (optional)" id="wl-note">
            <input id="wl-note" value={logForm.note} onChange={e => setLogForm(f => ({ ...f, note: e.target.value }))} className={LINE_INPUT} placeholder="Anything to remember" />
          </Field>
          <div className="flex gap-3">
            {editingLog && (
              <Button variant="secondary" onClick={handleDeleteLog} className="flex-1 !text-danger !border-danger">Delete</Button>
            )}
            <Button type="submit" className="flex-1">{editingLog ? 'Save changes' : 'Save'}</Button>
          </div>
        </form>
      </BottomSheet>

      {/* Body measurement sheet */}
      <BottomSheet
        open={metricModalOpen}
        onClose={() => { setMetricModalOpen(false); setEditingMetric(null) }}
        title={editingMetric ? 'Edit measurements' : 'Log measurements'}
      >
        <form onSubmit={handleSaveMetric} className="flex flex-col gap-5">
          <Field label="Date" id="bm-date">
            <input id="bm-date" type="date" value={metricForm.date} onChange={e => setMetricForm(f => ({ ...f, date: e.target.value }))} className={`${LINE_INPUT} disabled:opacity-60`} required disabled={!!editingMetric} />
          </Field>
          <div className="grid grid-cols-2 gap-x-5 gap-y-5">
            {METRIC_KEYS.map(k => (
              <Field key={k} label={`${METRIC_NAME[k]} (${k === 'body_fat' ? '%' : 'in'})`} id={`bm-${k}`}>
                <input id={`bm-${k}`} type="number" inputMode="decimal" step="0.1" value={metricForm[k]} onChange={e => setMetricForm(f => ({ ...f, [k]: e.target.value }))} className={`${LINE_INPUT} tabular-nums`} />
              </Field>
            ))}
          </div>
          <Field label="Note (optional)" id="bm-note">
            <input id="bm-note" value={metricForm.note} onChange={e => setMetricForm(f => ({ ...f, note: e.target.value }))} className={LINE_INPUT} />
          </Field>
          <div className="flex gap-3">
            {editingMetric && (
              <Button variant="secondary" onClick={handleDeleteMetric} className="flex-1 !text-danger !border-danger">Delete</Button>
            )}
            <Button type="submit" className="flex-1">{editingMetric ? 'Save changes' : 'Save'}</Button>
          </div>
        </form>
      </BottomSheet>

      {/* Goal sheet */}
      <BottomSheet open={goalModalOpen} onClose={() => setGoalModalOpen(false)} title="Body goal">
        <form onSubmit={handleSaveGoal} className="flex flex-col gap-5">
          <Field label="Target weight (lb)" id="bg-target">
            <input id="bg-target" type="number" inputMode="decimal" step="0.1" value={goalForm.target_weight} onChange={e => setGoalForm(f => ({ ...f, target_weight: e.target.value }))} className={`${LINE_INPUT} !text-[28px] font-extrabold tabular-nums`} required />
          </Field>
          <Field label="Target date" id="bg-date">
            <input id="bg-date" type="date" value={goalForm.target_date} onChange={e => setGoalForm(f => ({ ...f, target_date: e.target.value }))} className={LINE_INPUT} />
          </Field>
          <div className="grid grid-cols-2 gap-5">
            <Field label="Height (ft)" id="bg-ft">
              <input id="bg-ft" type="number" inputMode="numeric" value={goalForm.height_ft} onChange={e => setGoalForm(f => ({ ...f, height_ft: e.target.value }))} className={`${LINE_INPUT} tabular-nums`} />
            </Field>
            <Field label="Height (in)" id="bg-in">
              <input id="bg-in" type="number" inputMode="numeric" value={goalForm.height_in} onChange={e => setGoalForm(f => ({ ...f, height_in: e.target.value }))} className={`${LINE_INPUT} tabular-nums`} />
            </Field>
          </div>
          <p className="text-[13.5px] text-muted -mt-1">Your rate and projected date come from your last 4 weeks of weigh-ins.</p>
          <Button type="submit" full>Save goal</Button>
        </form>
      </BottomSheet>
    </div>
  )
}

// Inputs written on the page's line: no box, a pen underline.
const LINE_INPUT = 'w-full bg-transparent border-0 border-b-2 border-pen rounded-none !px-0 py-2 text-[17px] text-fg focus:border-accent focus:shadow-none'

const METRIC_NAME = { waist: 'Waist', chest: 'Chest', hips: 'Hips', body_fat: 'Body fat' }
const METRIC_SHORT = { waist: 'waist', chest: 'chest', hips: 'hips', body_fat: 'BF' }
const METRIC_UNIT = { waist: ' in', chest: ' in', hips: ' in', body_fat: '%' }

function Field({ label, id, children }) {
  return (
    <div className="flex flex-col gap-1">
      <label htmlFor={id} className="wi-label">{label}</label>
      {children}
    </div>
  )
}

function PencilIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className="opacity-85">
      <path d="M4 20h4L19 9l-4-4L4 16v4z" />
      <path d="M13.5 6.5l4 4" />
    </svg>
  )
}

/** Whole days from one 'YYYY-MM-DD' to another. */
function daysApart(a, b) {
  const da = parseDateLocal(a)
  const db = parseDateLocal(b)
  if (!da || !db) return 0
  return Math.round((db - da) / 86400000)
}

/** "Feb 8", with the year when it's far off. */
function dayLabel(iso) {
  const d = parseDateLocal(iso)
  if (!d) return ''
  const far = Math.abs(d - new Date()) > 300 * 86400000
  return d.toLocaleDateString('en-US', far ? { month: 'short', day: 'numeric', year: 'numeric' } : { month: 'short', day: 'numeric' })
}

/**
 * The handwritten pace note under the chart, from computePace's own
 * status and projected date. Sage = on track, mustard = a little behind,
 * orange = off pace; the words say it too.
 */
function paceNote(pace, targetWeight, targetDate) {
  if (!targetWeight || !pace) return null
  if (typeof pace.label === 'string' && pace.label.startsWith('Goal reached')) {
    return { text: `you've reached ${targetWeight}, nice work`, cls: 'text-sage' }
  }
  const when = pace.projectedDate ? dayLabel(pace.projectedDate) : null
  const goalDay = targetDate ? dayLabel(targetDate) : null
  if (pace.status === 'green' && when) return { text: `on this pace: ${targetWeight} by about ${when}`, cls: 'text-sage' }
  if (pace.status === 'yellow' && when) {
    return { text: `a little behind: ${targetWeight} by about ${when}${goalDay ? `, goal ${goalDay}` : ''}`, cls: 'text-mustard' }
  }
  if (pace.status === 'red') {
    if (when) return { text: `off pace: ${targetWeight} by about ${when}${goalDay ? `, after your ${goalDay} goal` : ''}`, cls: 'text-accent' }
    return { text: `off pace: the trend is moving away from ${targetWeight}`, cls: 'text-accent' }
  }
  return { text: 'a few more weigh-ins and a date shows up here', cls: 'text-pen-2' }
}

/**
 * How a measurement moved over about a month: the latest value against the
 * earliest one taken in the 31 days before it. Display only.
 */
function measurementChange(metrics, key) {
  const withKey = metrics.filter(m => m[key] != null)
  if (withKey.length < 2) return null
  const last = withKey[withKey.length - 1]
  const lastDay = parseDateLocal(last.date)
  const from = new Date(lastDay)
  from.setDate(from.getDate() - 31)
  const base = withKey.find(m => m !== last && parseDateLocal(m.date) >= from)
  if (!base) return null
  return { diff: Number(last[key]) - Number(base[key]), since: base.date }
}

function RatingPicker({ id, label, value, onChange }) {
  return (
    <div role="group" aria-labelledby={id}>
      <p id={id} className="wi-label mb-2">{label}</p>
      <div className="flex gap-2">
        {[1, 2, 3, 4, 5].map(n => {
          const selected = String(value) === String(n)
          return (
            <button
              type="button"
              key={n}
              onClick={() => onChange(selected ? '' : String(n))}
              aria-pressed={selected}
              className={`flex-1 h-11 rounded-[12px] border-[1.6px] border-pen text-[16px] font-bold tabular-nums ${selected ? '' : 'bg-card text-pen'}`}
              style={selected ? { background: 'var(--nb-sage)', color: 'var(--nb-on-sage)', boxShadow: '2px 2px 0 var(--nb-pen)' } : undefined}
            >
              {n}
            </button>
          )
        })}
      </div>
    </div>
  )
}

/* ─── Weekly Insights panel ─── */
function WeeklyInsights({ logs, expenses, foodLogs }) {
  const rows = useMemo(() => {
    if (!logs || logs.length === 0) return []
    const out = []
    const today = new Date()
    const thisMon = mondayOf(today)
    for (let i = 0; i < 4; i++) {
      const start = new Date(thisMon)
      start.setDate(start.getDate() - i * 7)
      const end = new Date(start)
      end.setDate(end.getDate() + 6)

      const weekWeights = logs.filter(l => {
        const d = parseDateLocal(l.date)
        return d >= start && d <= end
      })
      if (weekWeights.length === 0) continue
      const avgWeight = weekWeights.reduce((s, p) => s + p.weight, 0) / weekWeights.length

      const prevStart = new Date(start)
      prevStart.setDate(prevStart.getDate() - 7)
      const prevEnd = new Date(start)
      prevEnd.setDate(prevEnd.getDate() - 1)
      const prevWeights = logs.filter(l => {
        const d = parseDateLocal(l.date)
        return d >= prevStart && d <= prevEnd
      })
      const prevAvg = prevWeights.length ? prevWeights.reduce((s, p) => s + p.weight, 0) / prevWeights.length : null

      const weekFood = (foodLogs || []).filter(f => {
        const d = f.logged_at ? new Date(f.logged_at) : null
        return d && d >= start && d <= new Date(end.getTime() + 86399999)
      })
      const dayKeys = new Set(weekFood.map(f => new Date(f.logged_at).toDateString()))
      const daysLogged = dayKeys.size
      const weekCals = weekFood.reduce((s, f) => s + Number(f.calories || 0), 0)
      const avgCals = daysLogged > 0 ? weekCals / daysLogged : null

      const weekEatingOut = (expenses || [])
        .filter(e => {
          if (e.is_recurring) return false
          if ((e.category || 'other') !== 'eating_out' && e.category !== 'food') return false
          const d = parseDateLocal(e.date)
          return d && d >= start && d <= end
        })
        .reduce((s, e) => s + Number(e.amount), 0)

      out.push({
        label: i === 0 ? 'This week' : i === 1 ? 'Last week' : `${i} weeks ago`,
        start: toLocalISODate(start),
        end: toLocalISODate(end),
        avgWeight,
        weightChange: prevAvg != null ? avgWeight - prevAvg : null,
        avgCals,
        daysLogged,
        eatingOut: weekEatingOut,
      })
    }
    return out
  }, [logs, expenses, foodLogs])

  if (rows.length === 0) return null

  return (
    <section className="flex flex-col">
      <SectionHeader title="Week by week" meta="last 4 weeks" />
      <Group>
        {rows.map(r => (
          <div key={r.start} className="py-3.5">
            <div className="flex items-baseline justify-between gap-3">
              <span className="text-[16px] font-semibold text-fg">{r.label}</span>
              <span className="text-[13px] text-muted tabular-nums whitespace-nowrap">{dayLabel(r.start)} – {dayLabel(r.end)}</span>
            </div>
            <div className="grid grid-cols-3 gap-3 mt-2.5">
              <InsightCell
                label="Avg weight"
                value={`${r.avgWeight.toFixed(1)} lb`}
                delta={r.weightChange != null ? `${r.weightChange < 0 ? '−' : '+'}${Math.abs(r.weightChange).toFixed(1)} lb` : null}
                deltaCls={r.weightChange == null ? '' : r.weightChange < 0 ? 'text-sage' : 'text-mustard'}
              />
              <InsightCell
                label="Kcal a day"
                value={r.avgCals != null ? Math.round(r.avgCals).toLocaleString() : '—'}
                sub={r.avgCals != null ? `${r.daysLogged} day${r.daysLogged === 1 ? '' : 's'} logged` : 'no food logs'}
              />
              <InsightCell label="Eating out" value={formatCurrency(r.eatingOut)} />
            </div>
          </div>
        ))}
      </Group>
      <p className="text-[13.5px] text-muted mt-2">Side by side, so you can spot your own patterns.</p>
    </section>
  )
}

function InsightCell({ label, value, delta, deltaCls, sub }) {
  return (
    <div className="min-w-0">
      <p className="text-[12.5px] font-semibold text-muted truncate">{label}</p>
      <p className="text-[16px] font-bold text-fg tabular-nums mt-0.5 whitespace-nowrap">{value}</p>
      {delta && <p className={`text-[12.5px] font-semibold tabular-nums mt-0.5 ${deltaCls}`}>{delta}</p>}
      {sub && <p className="text-[12px] text-muted mt-0.5 leading-snug">{sub}</p>}
    </div>
  )
}
