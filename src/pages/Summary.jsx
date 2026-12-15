import { useMemo } from 'react'
import { useNavigate } from 'react-router-dom'
import { AppHeader, ColorCard, Group, MarkerBar, MonthPill, SectionHeader } from '../components/ui'
import SkeletonLoader from '../components/SkeletonLoader'
import { useExpenses } from '../hooks/useExpenses'
import { useFoodLogs } from '../hooks/useFoodLogs'
import { useMonthNavigation } from '../hooks/useMonthNavigation'
import { filterByMonth } from '../lib/dateFilters'
import { exportExpensesCSV, exportFoodLogsCSV } from '../lib/csvExport'
import { formatCurrency } from '../lib/helpers'
import {
  compareToLastMonth, lastMonths, categoryChanges, topPlaces, weekdaySpend,
} from '../lib/moneyInsights'

// Wealth → Insights: the patterns. How am I trending? Each section answers
// a question the other money pages don't: against last month, over half a
// year, which categories moved, where the money goes, which days it goes.
// What's left to spend is Budget's job; the list itself is Expenses'.
// Calories, workouts and body goals live on Home, Body and Workout.

const PEN_ORANGE = { color: 'var(--wi-orange)' }

export default function Summary() {
  const navigate = useNavigate()
  const { expenses, loading: expLoading } = useExpenses()
  const { logs, loading: foodLoading } = useFoodLogs()
  const { selectedMonth, goToPrev, goToNext, goToCurrentMonth, isCurrentMonth, label } = useMonthNavigation()
  const loading = expLoading || foodLoading
  const { year, month } = selectedMonth

  const monthExpenses = useMemo(() => filterByMonth(expenses, year, month, 'date'), [expenses, year, month])
  const monthLogs = useMemo(() => filterByMonth(logs, year, month, 'logged_at'), [logs, year, month])

  const vs = useMemo(() => compareToLastMonth(expenses, year, month), [expenses, year, month])
  const history = useMemo(() => lastMonths(expenses, year, month), [expenses, year, month])
  const changes = useMemo(() => categoryChanges(expenses, year, month), [expenses, year, month])
  const places = useMemo(() => topPlaces(expenses, year, month), [expenses, year, month])
  const week = useMemo(() => weekdaySpend(expenses, year, month), [expenses, year, month])

  if (loading) return <div className="page-container"><SkeletonLoader count={5} height="h-36" /></div>

  const nothingYet = vs.now === 0 && vs.before === 0
  const less = vs.diff <= 0
  const pctChange = vs.before > 0 ? Math.round((Math.abs(vs.diff) / vs.before) * 100) : null
  const placesMax = places.length ? places[0].total : 0

  return (
    <div className="page-container">
      <div>
        <AppHeader caption="Wealth" title="Insights" />
        <div className="mt-4 flex">
          <MonthPill
            label={label}
            isCurrentMonth={isCurrentMonth}
            onPrev={goToPrev}
            onNext={goToNext}
            onToday={goToCurrentMonth}
          />
        </div>
      </div>

      {/* The headline: this month against last, like for like. Sage when
          you spent less, orange when more. */}
      {nothingYet ? (
        <div className="rounded-[18px] border-[1.6px] border-dashed border-pen-soft px-5 py-6 text-center">
          <p className="nb-hand text-[28px]">Nothing to compare yet</p>
          <p className="text-[15px] text-muted mt-1">Log a few expenses and the trends show up here.</p>
        </div>
      ) : (
        <ColorCard tone={less ? 'sage' : 'orange'} tilt={-1}>
          <p className="nb-kicker">
            {vs.partial ? `First ${vs.day} day${vs.day === 1 ? '' : 's'} vs ${vs.prevLabel}` : `${label} vs ${vs.prevLabel}`}
          </p>
          <p className="nb-figure text-[52px] mt-1.5">
            {less ? '−' : '+'}{wholeDollars(Math.abs(vs.diff))}
          </p>
          <p className="text-[15px] font-semibold mt-1 tabular-nums">
            {wholeDollars(vs.now)} spent · {wholeDollars(vs.before)}{vs.partial ? " by this point" : ""} in {vs.prevLabel}
          </p>
          <p className="nb-hand text-[21px] mt-3" style={{ color: 'inherit' }}>
            {vs.before === 0
              ? 'nothing logged last month to compare'
              : less
                ? `${pctChange}% less than last month, nice`
                : `${pctChange}% more than last month`}
          </p>
        </ColorCard>
      )}

      {/* Half a year, one bar a month, with the average as the pace tick. */}
      {history.max > 0 && (
        <section>
          <SectionHeader title="Last 6 months" meta={history.average > 0 ? `avg ${wholeDollars(history.average)}` : undefined} />
          <Group>
            {history.months.map(m => {
              const selected = m.y === year && m.m === month
              return (
                <div key={`${m.y}-${m.m}`} className="py-2.5">
                  <div className="flex items-baseline justify-between gap-2">
                    <p className={`text-[15px] ${selected ? 'font-bold text-fg' : 'text-muted'}`}>
                      {m.label}{selected && vs.partial ? ' (so far)' : ''}
                    </p>
                    <p className={`text-[15px] tabular-nums ${selected ? 'font-bold text-fg' : 'text-fg'}`}>
                      {m.total > 0 ? wholeDollars(m.total) : '—'}
                    </p>
                  </div>
                  <MarkerBar
                    value={m.total / history.max}
                    pace={history.average > 0 ? history.average / history.max : undefined}
                    tone={selected ? 'orange' : 'mustard'}
                    height={10}
                    className="mt-1.5"
                  />
                </div>
              )
            })}
          </Group>
          <p className="text-[13px] text-muted mt-2">The pen tick is your average month.</p>
        </section>
      )}

      {/* Which categories moved most against last month. */}
      {changes.length > 0 && (
        <section>
          <SectionHeader title="Biggest changes" meta={`vs ${vs.prevLabel}`} />
          <Group>
            {changes.map(c => {
              const up = c.diff > 0
              return (
                <div key={c.category} className="flex items-baseline justify-between gap-3 py-3">
                  <p className="min-w-0">
                    <span className="block text-[16px] font-semibold text-fg truncate">{capitalise(c.label)}</span>
                    <span className="block text-[13px] text-muted tabular-nums">
                      {wholeDollars(c.now)} now · {wholeDollars(c.before)} in {vs.prevLabel}
                    </span>
                  </p>
                  <p
                    className="shrink-0 text-[17px] font-bold tabular-nums"
                    style={up ? PEN_ORANGE : { color: 'var(--wi-sage)' }}
                  >
                    {up ? '↑' : '↓'} {wholeDollars(Math.abs(c.diff))}
                  </p>
                </div>
              )
            })}
          </Group>
        </section>
      )}

      {/* Where it goes: the places, from each expense's note. */}
      {places.length > 0 && (
        <section>
          <SectionHeader title="Where it goes" meta={label} />
          <Group>
            {places.map((p, i) => (
              <div key={p.name} className="py-3">
                <div className="flex items-baseline justify-between gap-2">
                  <p className="min-w-0 flex items-baseline gap-2">
                    <span className="text-[16px] font-semibold text-fg truncate">{p.name}</span>
                    <span className="text-[13px] text-muted shrink-0 tabular-nums">{p.count}×</span>
                    {i === 0 && p.count >= 3 && (
                      <span className="nb-hand text-[19px] shrink-0" style={PEN_ORANGE}>your regular</span>
                    )}
                  </p>
                  <p className="text-[16px] font-bold text-fg tabular-nums shrink-0">{formatCurrency(p.total)}</p>
                </div>
                <MarkerBar value={placesMax > 0 ? p.total / placesMax : 0} tone="orange" height={10} className="mt-2" />
              </div>
            ))}
          </Group>
        </section>
      )}

      {/* Which days of the week the money goes, over the last 3 months. */}
      {week.max > 0 && (
        <section>
          <SectionHeader title="Your spending days" meta="last 3 months" />
          <div className="flex items-end justify-between gap-2 h-[120px] mt-4" aria-hidden="true">
            {week.days.map(d => (
              <div key={d.short} className="flex-1 flex flex-col items-center justify-end h-full gap-1.5">
                <div
                  className="w-full max-w-[34px] rounded-[4px_8px_4px_3px] border-[1.4px] border-pen"
                  style={{
                    height: `${Math.max(4, (d.total / week.max) * 100)}%`,
                    background: week.top && d.short === week.top.short ? 'rgb(217 98 43 / 0.75)' : 'rgb(226 180 69 / 0.62)',
                  }}
                />
                <span className={`text-[13px] ${week.top && d.short === week.top.short ? 'font-bold text-fg' : 'text-muted'}`}>{d.short}</span>
              </div>
            ))}
          </div>
          <ul className="sr-only">
            {week.days.map(d => <li key={d.short}>{d.label}: {wholeDollars(d.total)}</li>)}
          </ul>
          {week.top && (
            <p className="nb-hand text-[21px] mt-3" style={PEN_ORANGE}>
              {week.top.label}s are your big spending day
            </p>
          )}
        </section>
      )}

      {/* Export section */}
      {(monthExpenses.length > 0 || monthLogs.length > 0) && (
        <section>
          <SectionHeader title="Export data" meta={`${label} · CSV`} />
          <Group>
            {monthExpenses.length > 0 && (
              <ExportRow
                key="expenses"
                title="Export expenses"
                count={monthExpenses.length}
                noun="expense"
                onClick={() => exportExpensesCSV(monthExpenses, label)}
              />
            )}
            {monthLogs.length > 0 && (
              <ExportRow
                key="food"
                title="Export food log"
                count={monthLogs.length}
                noun="meal"
                onClick={() => exportFoodLogsCSV(monthLogs, label)}
              />
            )}
          </Group>
        </section>
      )}

      <button
        type="button"
        onClick={() => navigate('/money/budget')}
        className="text-[15px] font-bold text-accent min-h-11 self-start"
      >
        How much is left to spend? See Budget →
      </button>
    </div>
  )
}

// "$1,250": cents add nothing to a trend.
function wholeDollars(value) {
  return formatCurrency(Math.round(Number(value) || 0)).replace(/\.00$/, '')
}

// One CSV download on the ruled lines.
function ExportRow({ title, count, noun, onClick }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={`${title} (${count}) as CSV`}
      className="w-full min-h-[56px] flex items-center gap-3 py-3 text-left active:bg-card-2/60"
    >
      <span className="min-w-0 flex-1">
        <span className="block text-[16px] font-medium text-fg truncate">{title}</span>
        <span className="block mt-0.5 text-[14px] text-muted tabular-nums">{count} {noun}{count !== 1 ? 's' : ''}</span>
      </span>
      <span className="shrink-0 inline-flex items-center gap-1.5 text-[15px] font-bold text-pen">
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.4} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M12 4v12M6 11l6 6 6-6M5 20h14" />
        </svg>
        CSV
      </span>
    </button>
  )
}

function capitalise(text) {
  return typeof text === 'string' && text ? text.charAt(0).toUpperCase() + text.slice(1) : text
}
