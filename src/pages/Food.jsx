import { useState, useRef, useMemo } from 'react'
import { createPortal } from 'react-dom'
import toast from 'react-hot-toast'
import { AppHeader, BottomSheet as Modal, Button, ColorCard, Group, HandBox, MonthPill, SectionHeader } from '../components/ui'
import CameraModal from '../components/CameraModal'
import MacroRing, { macroShares } from '../components/MacroRing'
import SkeletonLoader from '../components/SkeletonLoader'
import JumpToTodayButton from '../components/JumpToTodayButton'
import { useFoodLogs, MICRO_KEYS, sumMicronutrients } from '../hooks/useFoodLogs'
import { useMonthNavigation } from '../hooks/useMonthNavigation'
import { useAiCorrections } from '../hooks/useAiCorrections'
import { useFeatures } from '../hooks/useFeatures'
import DayPicker from '../components/DayPicker'
import { filterByMonth, filterByDay, getDaysWithData } from '../lib/dateFilters'
import { analyzeFood, analyzeFoodText } from '../lib/ai'
import { getMealType } from '../lib/helpers'

// Health · Food (redesign D × C). What's been eaten, taped in on a sage
// card with a ring for where the calories came from; protein, carbs and
// fat on the ruled lines; then the meals, ticked off. Words in pen,
// numbers printed.
export default function Food() {
  const { logs, todayLogs, todayCalories, todayProtein, todayCarbs, todayFat, loading, addFoodLog, updateFoodLog, deleteFoodLog } = useFoodLogs()
  const { selectedMonth, goToPrev, goToNext, goToCurrentMonth, isCurrentMonth, label } = useMonthNavigation()
  const { findSimilar, saveCorrection } = useAiCorrections()
  const { hasFeature } = useFeatures()
  const aiEnabled = hasFeature('ai_food_analysis')
  const [modalOpen, setModalOpen] = useState(false)
  const [editModalOpen, setEditModalOpen] = useState(false)
  const [editingEntry, setEditingEntry] = useState(null)
  const [cameraOpen, setCameraOpen] = useState(false)
  const [photoMenuOpen, setPhotoMenuOpen] = useState(false)
  const [analyzing, setAnalyzing] = useState(false)
  const [smartText, setSmartText] = useState('')
  const [servings, setServings] = useState(1)
  const [form, setForm] = useState({ food_name: '', description: '', calories: '', protein: '', carbs: '', fat: '', meal_type: getMealType() })
  const [editForm, setEditForm] = useState({ food_name: '', description: '', calories: '', protein: '', carbs: '', fat: '', meal_type: '', logged_at: '' })
  const [selectedDay, setSelectedDay] = useState(new Date().getDate())
  // Remember the AI's original pre-fill so we can compare with what
  // the user ultimately saved and log the delta as a correction.
  const [aiResult, setAiResult] = useState(null)
  const [aiSource, setAiSource] = useState(null)
  const galleryRef = useRef()
  const photoBtnRef = useRef(null)

  const handleSmartAnalyze = async () => {
    if (!smartText.trim()) return
    setAnalyzing(true)
    try {
      const query = smartText.trim()
      // Seed the prompt with any past corrections on similar items so
      // the model calibrates to this user's usual portions.
      const corrections = await findSimilar({ source: `text:${query}`, aiFoodName: null }).catch(() => [])
      const result = await analyzeFoodText(query, { corrections })
      setAiResult(result)
      setAiSource(`text:${query}`)
      setForm({
        food_name: result.food_name || 'Meal',
        description: result.description || query,
        calories: String(result.calories || ''),
        protein: String(result.protein_g || ''),
        carbs: String(result.carbs_g || ''),
        fat: String(result.fat_g || ''),
        meal_type: result.meal_type_guess || getMealType(),
      })
      if (result._reconciled) {
        toast('Adjusted calories to match macros', { icon: '⚖️' })
      }
      setSmartText('')
    } catch (err) {
      console.error('AI analyze error:', err)
      toast.error(err.message || 'Could not analyze. Fill in manually below.')
    }
    setAnalyzing(false)
  }

  // Filter logs: month → day (memoized)
  const monthLogs = useMemo(
    () => filterByMonth(logs, selectedMonth.year, selectedMonth.month, 'logged_at'),
    [logs, selectedMonth.year, selectedMonth.month]
  )
  const dayLogs = useMemo(
    () => filterByDay(monthLogs, selectedDay, 'logged_at'),
    [monthLogs, selectedDay]
  )
  const foodDaysWithData = useMemo(
    () => getDaysWithData(monthLogs, 'logged_at'),
    [monthLogs]
  )

  // Reset day selection when month changes
  const monthKey = `${selectedMonth.year}-${selectedMonth.month}`
  const [prevMonthKey, setPrevMonthKey] = useState(monthKey)
  if (monthKey !== prevMonthKey) { setPrevMonthKey(monthKey); setSelectedDay(null) }

  // Stats for the hero card (scoped to day if selected, else month)
  const stats = useMemo(() => {
    const statsLogs = selectedDay !== null ? dayLogs : monthLogs
    const statCalories = statsLogs.reduce((s, l) => s + Number(l.calories || 0), 0)
    const statProtein = statsLogs.reduce((s, l) => s + Number(l.protein || 0), 0)
    const statCarbs = statsLogs.reduce((s, l) => s + Number(l.carbs || 0), 0)
    const statFat = statsLogs.reduce((s, l) => s + Number(l.fat || 0), 0)
    const daysWithLogs = new Set(monthLogs.map(l => new Date(l.logged_at).toDateString())).size
    const avgDailyCalories = daysWithLogs > 0 ? Math.round(statCalories / daysWithLogs) : 0
    return { statCalories, statProtein, statCarbs, statFat, daysWithLogs, avgDailyCalories }
  }, [selectedDay, dayLogs, monthLogs])
  const { statCalories, statProtein, statCarbs, statFat, daysWithLogs, avgDailyCalories } = stats

  const runPhotoAnalysis = async (base64, mimeType) => {
    // First pass: analyze without user corrections to get a preliminary
    // food_name, then refetch with matching corrections and reanalyze.
    // For photo we can't match corrections ahead of time, so pull the
    // 5 most recent and let the model decide what's relevant.
    const corrections = await findSimilar({ aiFoodName: null, source: 'photo:recent', limit: 5 }).catch(() => [])
    const result = await analyzeFood(base64, { mimeType, corrections })
    setAiResult(result)
    setAiSource(`photo:${result.food_name || 'unknown'}`)
    setForm({
      food_name: result.food_name || 'Meal',
      description: result.description || '',
      calories: String(result.calories || ''),
      protein: String(result.protein_g || ''),
      carbs: String(result.carbs_g || ''),
      fat: String(result.fat_g || ''),
      meal_type: result.meal_type_guess || getMealType(),
    })
    if (result._reconciled) {
      toast('Adjusted calories to match macros', { icon: '⚖️' })
    }
  }

  const handleCameraCapture = async (base64) => {
    setCameraOpen(false)
    setAnalyzing(true)
    setModalOpen(true)
    try {
      // CameraModal always produces a JPEG.
      await runPhotoAnalysis(base64, 'image/jpeg')
    } catch (err) { console.error('Photo analyze error:', err); toast.error(err.message || 'Could not analyze photo.') }
    setAnalyzing(false)
  }

  const handleGalleryUpload = async (e) => {
    const file = e.target.files?.[0]
    if (!file) return
    setAnalyzing(true)
    setModalOpen(true)
    try {
      const base64 = await fileToBase64(file)
      // Use the browser-reported mime (heic, png, webp) — Gemini accepts
      // all common formats and quality degrades when we mislabel.
      const mimeType = file.type || 'image/jpeg'
      await runPhotoAnalysis(base64, mimeType)
    } catch (err) { console.error('Photo analyze error:', err); toast.error(err.message || 'Could not analyze photo.') }
    setAnalyzing(false)
  }

  const handleSubmit = async (e) => {
    e.preventDefault()
    // Visible feedback instead of a silent bail — iOS Safari sometimes
    // bypasses the form's `required` validation, and a silent return
    // looked identical to "save button doesn't work" from the user side.
    if (!form.food_name?.trim()) { toast.error('Add a name'); return }
    if (!form.calories || Number(form.calories) <= 0) { toast.error('Add calories'); return }
    const s = servings || 1
    try {
      // Scale micronutrients by serving count alongside macros.
      const micros = aiResult?.micronutrients
      let scaledMicros = null
      if (micros && typeof micros === 'object') {
        scaledMicros = {}
        for (const [k, v] of Object.entries(micros)) {
          scaledMicros[k] = v != null ? Math.round(Number(v) * s) : null
        }
      }
      // Persist the per-item breakdown so the user can revisit how
      // the AI arrived at the totals. Scale each item's calories +
      // macros by the same servings multiplier as the totals.
      let scaledItems = null
      if (Array.isArray(aiResult?.items) && aiResult.items.length > 0) {
        scaledItems = aiResult.items.map(it => ({
          name: it.name,
          portion: it.portion,
          calories: Math.round(Number(it.calories || 0) * s),
          protein_g: Math.round(Number(it.protein_g || 0) * s),
          carbs_g:   Math.round(Number(it.carbs_g   || 0) * s),
          fat_g:     Math.round(Number(it.fat_g     || 0) * s),
        }))
      }
      await addFoodLog({
        food_name: s > 1 ? `${form.food_name} (x${s})` : form.food_name,
        description: form.description || null,
        calories: Math.round(Number(form.calories) * s),
        protein: Math.round((Number(form.protein) || 0) * s),
        carbs: Math.round((Number(form.carbs) || 0) * s),
        fat: Math.round((Number(form.fat) || 0) * s),
        meal_type: form.meal_type,
        micronutrients: scaledMicros,
        items: scaledItems,
      })
      // If AI pre-filled this log and the user changed it before saving,
      // record the correction so future prompts can calibrate. Compare
      // against per-serving values, not multiplied totals.
      if (aiResult) {
        saveCorrection({
          source: aiSource,
          ai: aiResult,
          user: {
            food_name: form.food_name,
            calories: Number(form.calories),
            protein: Number(form.protein) || 0,
            carbs: Number(form.carbs) || 0,
            fat: Number(form.fat) || 0,
          },
        })
      }
      toast.success('Food logged!')
      setModalOpen(false)
      resetForm()
      setServings(1)
      setAiResult(null)
      setAiSource(null)
    } catch (err) { console.error('Save food error:', err); toast.error(err?.message || 'Failed to save') }
  }

  const openEditEntry = (entry) => {
    setEditingEntry(entry)
    setEditForm({
      food_name: entry.food_name || '',
      description: entry.description || '',
      calories: String(entry.calories || ''),
      protein: String(entry.protein || ''),
      carbs: String(entry.carbs || ''),
      fat: String(entry.fat || ''),
      meal_type: entry.meal_type || 'snack',
      logged_at: entry.logged_at ? entry.logged_at.split('T')[0] : '',
    })
    setEditModalOpen(true)
  }

  const handleEditSubmit = async (e) => {
    e.preventDefault()
    if (!editingEntry) return
    try {
      await updateFoodLog(editingEntry.id, {
        food_name: editForm.food_name,
        description: editForm.description || null,
        calories: Number(editForm.calories),
        protein: Number(editForm.protein) || 0,
        carbs: Number(editForm.carbs) || 0,
        fat: Number(editForm.fat) || 0,
        meal_type: editForm.meal_type,
        logged_at: editForm.logged_at ? new Date(editForm.logged_at + 'T12:00:00').toISOString() : editingEntry.logged_at,
      })
      toast.success('Updated!')
      setEditModalOpen(false)
      setEditingEntry(null)
    } catch (err) { console.error('Update food error:', err); toast.error(err?.message || 'Failed to save') }
  }

  const handleDeleteFromEdit = async () => {
    if (!editingEntry) return
    try {
      await deleteFoodLog(editingEntry.id)
      toast.success('Deleted!')
      setEditModalOpen(false)
      setEditingEntry(null)
    } catch { toast.error('Failed to delete') }
  }

  const resetForm = () => setForm({ food_name: '', description: '', calories: '', protein: '', carbs: '', fat: '', meal_type: getMealType() })

  // Reset form date/values to today when add modal opens
  const openAddModal = () => {
    resetForm()
    setServings(1)
    setSmartText('')
    setAiResult(null)
    setAiSource(null)
    setModalOpen(true)
  }

  // Group month-filtered logs by date (memoized)
  const groupedByDate = useMemo(
    () => dayLogs.reduce((acc, log) => {
      const date = new Date(log.logged_at).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' })
      if (!acc[date]) acc[date] = []
      acc[date].push(log)
      return acc
    }, {}),
    [dayLogs]
  )

  // What the card and rows show: the selected day, a past month, or (on
  // this month with no day picked) today — the same numbers as before.
  const useStats = selectedDay !== null || !isCurrentMonth
  const shownCalories = useStats ? statCalories : todayCalories
  const shownProtein = useStats ? statProtein : todayProtein
  const shownCarbs = useStats ? statCarbs : todayCarbs
  const shownFat = useStats ? statFat : todayFat
  const isMonthView = selectedDay === null && !isCurrentMonth
  const todayNum = new Date().getDate()
  const selectedIsToday = isCurrentMonth && selectedDay === todayNum
  const dayLabel = selectedDay !== null
    ? new Date(selectedMonth.year, selectedMonth.month, selectedDay).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' })
    : null
  const kicker = isMonthView
    ? `Eaten in ${label}`
    : selectedDay === null || selectedIsToday ? 'Eaten today' : `Eaten ${dayLabel}`
  const entryCount = selectedDay !== null ? dayLogs.length : isCurrentMonth ? todayLogs.length : monthLogs.length
  const shares = macroShares({ protein: shownProtein, carbs: shownCarbs, fat: shownFat })
  const hasMacros = shares.total > 0
  const dateGroups = Object.entries(groupedByDate)
  const jumpToToday = () => { goToCurrentMonth(); setSelectedDay(new Date().getDate()) }

  return (
    <div className="page-container">
      {/* The month control sits under the title: beside it, the
          handwritten title and the pill don't both fit on a phone. */}
      <div>
        <AppHeader caption="Health" title="Food" />
        <div className="flex mt-4">
          <MonthPill
            label={label}
            isCurrentMonth={isCurrentMonth}
            onPrev={() => { goToPrev(); setSelectedDay(null) }}
            onNext={() => { goToNext(); setSelectedDay(null) }}
            onToday={jumpToToday}
          />
        </div>
        <input ref={galleryRef} type="file" accept="image/*" className="hidden" onChange={handleGalleryUpload} />
      </div>

      <div className="flex flex-col gap-2">
        <DayPicker year={selectedMonth.year} month={selectedMonth.month} selectedDay={selectedDay} onSelectDay={setSelectedDay} daysWithData={foodDaysWithData} />
        <JumpToTodayButton isCurrentMonth={isCurrentMonth} selectedDay={selectedDay} onJump={jumpToToday} />
      </div>

      <div className="flex flex-col gap-8 md:grid md:grid-cols-[3fr_2fr] md:items-start md:gap-8">
        <div className="flex flex-col gap-5">
          {/* What's been eaten, taped in: sage is health. The ring is
              where the calories came from (protein, carbs, fat). */}
          <ColorCard tone="sage" tilt={-0.8} tapeX="58%">
            <div className="flex items-center gap-4">
              <MacroRing protein={shownProtein} carbs={shownCarbs} fat={shownFat} size={88} />
              <div className="min-w-0 flex-1">
                <p className="nb-kicker">{kicker}</p>
                <p className={`nb-figure ${isMonthView ? 'text-[46px]' : 'text-[54px]'} mt-1 tabular-nums`}>
                  {Math.round(shownCalories).toLocaleString()}
                </p>
                <p className="text-[14.5px] font-semibold mt-1.5 opacity-90">
                  {isMonthView
                    ? monthLogs.length > 0 ? `kcal · ${monthLogs.length} ${monthLogs.length === 1 ? 'entry' : 'entries'}` : 'kcal · nothing logged'
                    : entryCount === 0 ? 'kcal · nothing logged' : `kcal · ${entryCount} ${entryCount === 1 ? 'entry' : 'entries'}`}
                </p>
              </div>
            </div>
            {isMonthView && monthLogs.length > 0 && (
              <span className="nb-chip mt-3 tabular-nums">
                {daysWithLogs} day{daysWithLogs !== 1 ? 's' : ''} logged · about {avgDailyCalories.toLocaleString()} a day
              </span>
            )}
          </ColorCard>

          {/* Protein, carbs and fat on the ruled lines: grams printed, and a
              sage highlighter for each one's share of the calories. */}
          {hasMacros && (
            <Group>
              {[
                ['Protein', shownProtein, shares.protein],
                ['Carbs', shownCarbs, shares.carbs],
                ['Fat', shownFat, shares.fat],
              ].map(([name, grams, share]) => (
                <div key={name} className="py-3">
                  <div className="flex items-baseline justify-between gap-3">
                    <span className="text-[16px] font-semibold text-fg">{name}</span>
                    <span className="text-[15px] tabular-nums whitespace-nowrap">
                      <span className="font-bold text-fg">{Math.round(grams).toLocaleString()} g</span>
                      <span className="text-muted"> · {Math.round(share * 100)}% of kcal</span>
                    </span>
                  </div>
                  <FillBar value={share} className="mt-2" />
                </div>
              ))}
            </Group>
          )}

          <div className="flex gap-2.5">
            <Button size="md" className="flex-1" onClick={openAddModal}>+ Log food</Button>
            {aiEnabled && (
              <div className="relative flex-1">
                <Button
                  ref={photoBtnRef}
                  variant="secondary"
                  size="md"
                  full
                  onClick={() => setPhotoMenuOpen(p => !p)}
                  aria-haspopup="menu"
                  aria-expanded={photoMenuOpen}
                >
                  <span className="inline-flex items-center gap-2">
                    <CameraIcon />
                    Photo
                  </span>
                </Button>
                {/* Portalled: the page's settle-in animation makes its
                    children a containing block, which would trap the
                    full-screen tap-away layer inside the column. */}
                {photoMenuOpen && createPortal(
                  <>
                    <div className="fixed inset-0 z-40" onClick={() => setPhotoMenuOpen(false)} aria-hidden="true" />
                    <div role="menu" className="absolute z-50 min-w-[220px] bg-card rounded-[14px] nb-outline overflow-hidden" style={menuPlacement(photoBtnRef.current)}>
                      <button type="button" role="menuitem" onClick={() => { setPhotoMenuOpen(false); setCameraOpen(true) }} className="w-full min-h-12 px-4 text-left text-[15px] font-semibold text-fg active:bg-card-2 hover:bg-card-2 flex items-center gap-3">
                        <CameraIcon className="text-pen" /> Take a photo
                      </button>
                      <div className="border-t border-divider" aria-hidden="true" />
                      <button type="button" role="menuitem" onClick={() => { setPhotoMenuOpen(false); galleryRef.current.value = ''; galleryRef.current?.click() }} className="w-full min-h-12 px-4 text-left text-[15px] font-semibold text-fg active:bg-card-2 hover:bg-card-2 flex items-center gap-3">
                        <GalleryIcon className="text-pen" /> Upload from gallery
                      </button>
                    </div>
                  </>,
                  document.body
                )}
              </div>
            )}
          </div>
        </div>

        <div className="flex flex-col gap-8">
          {/* The meals, ticked off on the ruled lines; tap one to edit it. */}
          <section className="flex flex-col">
            <SectionHeader
              title="Meals"
              meta={!loading && dayLogs.length > 0 ? `${dayLogs.length} logged` : null}
            />

            {loading ? (
              <div className="mt-3"><SkeletonLoader count={4} /></div>
            ) : dateGroups.length === 0 ? (
              <div className="py-8 text-center">
                <p className="nb-hand text-[26px]">{isCurrentMonth ? 'nothing logged yet' : `nothing logged in ${label}`}</p>
                <p className="text-[14.5px] text-muted mt-1 max-w-[34ch] mx-auto">
                  {isCurrentMonth ? 'Start tracking your meals to see calories and macros.' : 'Try navigating to a different month.'}
                </p>
                {isCurrentMonth && (
                  <div className="flex justify-center flex-wrap gap-2.5 mt-4">
                    <Button variant="secondary" size="md" onClick={() => setCameraOpen(true)}>
                      <span className="inline-flex items-center gap-2"><CameraIcon /> Take photo</span>
                    </Button>
                    <Button size="md" onClick={openAddModal}>+ Log manually</Button>
                  </div>
                )}
              </div>
            ) : dateGroups.length === 1 ? (
              <Group>
                {dateGroups[0][1].map(item => <MealRow key={item.id} item={item} onClick={() => openEditEntry(item)} />)}
              </Group>
            ) : (
              <div className="flex flex-col gap-5 mt-3">
                {dateGroups.map(([date, items]) => {
                  const dayTotal = items.reduce((s, l) => s + Number(l.calories || 0), 0)
                  return (
                    <div key={date}>
                      <div className="flex justify-between items-baseline gap-3 pb-1 border-b border-divider">
                        <p className="wi-label">{date}</p>
                        <p className="text-[13px] font-bold text-fg tabular-nums">{Math.round(dayTotal).toLocaleString()} kcal</p>
                      </div>
                      <Group>
                        {items.map(item => <MealRow key={item.id} item={item} onClick={() => openEditEntry(item)} />)}
                      </Group>
                    </div>
                  )
                })}
              </div>
            )}
          </section>

          {/* Micronutrients — daily totals when a day is selected */}
          <MicronutrientsCard
            logs={selectedDay !== null ? dayLogs : monthLogs}
            label={selectedDay !== null ? (selectedIsToday ? 'today' : dayLabel) : isCurrentMonth ? 'this month' : label}
          />
        </div>
      </div>

      <Modal open={modalOpen} onClose={() => setModalOpen(false)} title="Log food">
        {analyzing ? (
          <div className="flex flex-col items-center py-10 gap-3" role="status">
            <div className="w-8 h-8 border-[2.5px] border-pen border-t-transparent rounded-full animate-spin" aria-hidden="true" />
            <p className="nb-hand text-[24px]">reading your meal…</p>
          </div>
        ) : (
          <>
            {/* Smart AI input — hidden for users without ai_food_analysis */}
            {aiEnabled && (
              <>
                <div className="mb-6">
                  <label htmlFor="food-smart" className="wi-label block mb-1.5">Describe what you ate</label>
                  <textarea
                    id="food-smart"
                    value={smartText}
                    onChange={e => setSmartText(e.target.value)}
                    placeholder="e.g. two eggs, two parathas, an apple, orange juice and a coffee"
                    className="w-full bg-card border-[1.6px] border-pen rounded-[14px] px-3.5 py-3 text-[16px] leading-snug text-fg resize-none focus:border-accent focus:shadow-none"
                    rows={3}
                    onKeyDown={e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); handleSmartAnalyze() } }}
                  />
                  <Button full className="mt-3" onClick={handleSmartAnalyze} disabled={!smartText.trim()}>
                    Analyze with AI
                  </Button>
                  <p className="text-[13px] text-muted mt-2">AI works out the calories and macros for you. Press Enter or tap Analyze.</p>
                </div>

                {/* AI breakdown — only meaningful when AI is enabled */}
                {aiResult && Array.isArray(aiResult.items) && aiResult.items.length > 0 && (
                  <AiBreakdown result={aiResult} />
                )}

                {/* Divider between AI and manual entry */}
                <div className="flex items-center gap-3 mb-5" aria-hidden="true">
                  <div className="flex-1 border-t-[1.5px] border-dashed border-pen-soft" />
                  <span className="nb-hand text-[20px] text-pen-2">or enter it yourself</span>
                  <div className="flex-1 border-t-[1.5px] border-dashed border-pen-soft" />
                </div>
              </>
            )}

            {/* Manual form */}
            <form onSubmit={handleSubmit} className="flex flex-col gap-5">
              <FoodFields form={form} setForm={setForm} idPrefix="add-food" placeholders />
              {/* Servings multiplier */}
              <div>
                <p id="add-food-servings" className="wi-label mb-1.5">Servings</p>
                <div className="flex items-center gap-3">
                  <button type="button" aria-label="One serving fewer" onClick={() => setServings(s => Math.max(1, s - 1))} className={STEP_BTN}>−</button>
                  <input aria-labelledby="add-food-servings" type="number" inputMode="numeric" min="1" max="20" value={servings} onChange={e => setServings(Math.max(1, Number(e.target.value) || 1))} className="w-16 bg-transparent border-0 border-b-2 border-pen rounded-none !px-0 py-1.5 text-center text-[20px] font-bold text-fg tabular-nums focus:border-accent focus:shadow-none" />
                  <button type="button" aria-label="One serving more" onClick={() => setServings(s => Math.min(20, s + 1))} className={STEP_BTN}>+</button>
                  {servings > 1 && <span className="text-[14px] text-muted tabular-nums">= {Math.round(Number(form.calories || 0) * servings).toLocaleString()} kcal total</span>}
                </div>
              </div>
              <Button type="submit" full>
                {servings > 1 ? `Save (${servings} servings)` : 'Save'}
              </Button>
            </form>
          </>
        )}
      </Modal>

      {/* Edit Food Entry Modal */}
      <Modal open={editModalOpen} onClose={() => { setEditModalOpen(false); setEditingEntry(null) }} title="Edit meal">
        {/* AI breakdown — only renders for entries saved with the
            items column populated (logged after the food_items
            migration). Old entries gracefully omit this card. */}
        {editingEntry && Array.isArray(editingEntry.items) && editingEntry.items.length > 0 && (
          <AiBreakdown
            result={{
              items: editingEntry.items,
              micronutrients: editingEntry.micronutrients,
            }}
            hint="The per-item breakdown the AI generated when this meal was first logged."
            defaultOpen={false}
          />
        )}
        <form onSubmit={handleEditSubmit} className="flex flex-col gap-5">
          <FoodFields form={editForm} setForm={setEditForm} idPrefix="edit-food" />
          <div>
            <label htmlFor="edit-food-date" className="wi-label block mb-1.5">Date</label>
            <input id="edit-food-date" type="date" value={editForm.logged_at} onChange={e => setEditForm(f => ({ ...f, logged_at: e.target.value }))} className={LINE_INPUT} />
          </div>
          <div className="flex gap-3">
            <Button variant="secondary" onClick={handleDeleteFromEdit} className="flex-1 !text-danger !border-danger">
              Delete
            </Button>
            <Button type="submit" className="flex-1">
              Save changes
            </Button>
          </div>
        </form>
      </Modal>

      <CameraModal open={cameraOpen} onClose={() => setCameraOpen(false)} onCapture={handleCameraCapture} />
    </div>
  )
}

// Inputs written on the page's line: no box, a pen underline.
const LINE_INPUT = 'w-full bg-transparent border-0 border-b-2 border-pen rounded-none !px-0 py-2 text-[17px] text-fg focus:border-accent focus:shadow-none'
const STEP_BTN = 'w-11 h-11 shrink-0 grid place-items-center rounded-[12px] border-[1.6px] border-pen bg-card text-pen text-[20px] font-bold active:opacity-70'

const MEAL_TYPES = [
  ['breakfast', 'Breakfast'],
  ['lunch', 'Lunch'],
  ['dinner', 'Dinner'],
  ['snack', 'Snack'],
]

function mealLabel(type) {
  const hit = MEAL_TYPES.find(([k]) => k === type)
  if (hit) return hit[1]
  return type ? type.charAt(0).toUpperCase() + type.slice(1) : ''
}

// The highlighter bar (the shared MarkerBar's look), with a sage that
// stays readable on the dark page: at night it uses the page's lighter
// sage, a little stronger, instead of the fixed light-mode tint. Past 1
// the fill turns orange and stops at the end, as MarkerBar does.
const FILL = {
  sage: 'bg-[rgb(93_132_86/0.55)] dark:bg-sage/85',
  mustard: 'bg-[rgb(226_180_69/0.62)]',
  orange: 'bg-[rgb(217_98_43/0.75)]',
}
function FillBar({ value = 0, tone = 'sage', height = 14, className = '' }) {
  const over = value > 1
  const pct = Math.max(0, Math.min(1, value)) * 100
  return (
    <div aria-hidden="true" className={`relative rounded-[4px] border-[1.4px] border-dashed border-pen-soft ${className}`} style={{ height }}>
      <i
        className={`wi-fill-x absolute inset-y-0 left-0 rounded-[3px_6px_4px_2px] ${FILL[over ? 'orange' : tone]}`}
        style={{ width: `${pct}%`, transform: 'skewX(-6deg)' }}
      />
    </div>
  )
}

// Where the photo menu goes, in page coordinates: under the Photo button,
// right-aligned to it, or above it when the button sits low on the screen
// (the tab bar covers the bottom).
function menuPlacement(anchor) {
  if (!anchor || typeof window === 'undefined') return { display: 'none' }
  const r = anchor.getBoundingClientRect()
  const right = document.documentElement.clientWidth - r.right
  const below = r.bottom + 8 + 110 < window.innerHeight - 110
  return below
    ? { top: r.bottom + window.scrollY + 8, right }
    : { top: r.top + window.scrollY - 8, right, transform: 'translateY(-100%)' }
}

function CameraIcon({ className = '' }) {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className={`shrink-0 ${className}`}>
      <path d="M4 8h3l1.6-2.4A1.4 1.4 0 0 1 9.8 5h4.4a1.4 1.4 0 0 1 1.2.6L17 8h3a1 1 0 0 1 1 1v9a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V9a1 1 0 0 1 1-1z" />
      <circle cx="12" cy="13" r="3.5" />
    </svg>
  )
}

function GalleryIcon({ className = '' }) {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className={`shrink-0 ${className}`}>
      <rect x="3" y="4" width="18" height="16" rx="2" />
      <circle cx="9" cy="10" r="1.8" />
      <path d="M21 16l-5-5-8 8" />
    </svg>
  )
}

// One meal on the ruled lines: a ticked box (it's been eaten), the name
// and what was in it printed beside it, the calories on the right.
function MealRow({ item, onClick }) {
  const type = mealLabel(item.meal_type)
  const detail = [type, item.description].filter(Boolean).join(' · ')
  const kcal = Math.round(Number(item.calories || 0)).toLocaleString()
  const p = Math.round(Number(item.protein || 0))
  const c = Math.round(Number(item.carbs || 0))
  const f = Math.round(Number(item.fat || 0))
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={`${item.food_name || type}${detail ? `, ${detail}` : ''}, ${kcal} kcal, ${p} g protein, ${c} g carbs, ${f} g fat. Edit`}
      className="w-full min-h-[64px] flex items-center gap-3 py-3 text-left active:bg-card-2/60"
    >
      <HandBox checked />
      <span className="min-w-0 flex-1">
        <span className="block text-[16px] font-semibold leading-snug text-fg truncate">{item.food_name || type}</span>
        {detail && <span className="block text-[13px] text-muted mt-0.5 truncate">{detail}</span>}
      </span>
      <span className="shrink-0 text-right">
        <span className="block text-[15px] font-bold tabular-nums text-fg">{kcal} kcal</span>
        <span className="block text-[12px] tabular-nums text-muted mt-0.5">P {p} · C {c} · F {f}</span>
      </span>
    </button>
  )
}

// The fields shared by the log and edit sheets, written on the lines.
function FoodFields({ form, setForm, idPrefix, placeholders = false }) {
  const id = k => `${idPrefix}-${k}`
  const set = k => e => setForm(f => ({ ...f, [k]: e.target.value }))
  return (
    <>
      <div>
        <p className="wi-label mb-2">Meal</p>
        <div className="flex flex-wrap gap-2" role="group" aria-label="Meal">
          {MEAL_TYPES.map(([value, name]) => {
            const active = form.meal_type === value
            return (
              <button
                key={value}
                type="button"
                aria-pressed={active}
                onClick={() => setForm(f => ({ ...f, meal_type: value }))}
                className={`min-h-11 px-3 rounded-[14px] border-[1.6px] border-pen text-[15px] font-semibold ${active ? 'text-white' : 'bg-card text-pen'}`}
                style={active ? { background: 'var(--nb-sage)', boxShadow: '2px 2px 0 var(--nb-pen)' } : undefined}
              >
                {name}
              </button>
            )
          })}
        </div>
      </div>
      <div>
        <label htmlFor={id('name')} className="wi-label block mb-1.5">Name</label>
        <input id={id('name')} placeholder={placeholders ? 'e.g. Breakfast plate' : undefined} value={form.food_name} onChange={set('food_name')} className={LINE_INPUT} required />
      </div>
      <div>
        <label htmlFor={id('desc')} className="wi-label block mb-1.5">What's in it</label>
        <textarea id={id('desc')} placeholder="Optional" value={form.description} onChange={set('description')} className={`${LINE_INPUT} resize-none`} rows={2} />
      </div>
      <div className="grid grid-cols-2 gap-x-5 gap-y-5">
        <div>
          <label htmlFor={id('cal')} className="wi-label block mb-1.5">Calories</label>
          <input id={id('cal')} placeholder={placeholders ? '0' : undefined} type="number" inputMode="numeric" value={form.calories} onChange={set('calories')} className={`${LINE_INPUT} tabular-nums`} required />
        </div>
        <div>
          <label htmlFor={id('protein')} className="wi-label block mb-1.5">Protein (g)</label>
          <input id={id('protein')} placeholder={placeholders ? '0' : undefined} type="number" inputMode="numeric" value={form.protein} onChange={set('protein')} className={`${LINE_INPUT} tabular-nums`} />
        </div>
        <div>
          <label htmlFor={id('carbs')} className="wi-label block mb-1.5">Carbs (g)</label>
          <input id={id('carbs')} placeholder={placeholders ? '0' : undefined} type="number" inputMode="numeric" value={form.carbs} onChange={set('carbs')} className={`${LINE_INPUT} tabular-nums`} />
        </div>
        <div>
          <label htmlFor={id('fat')} className="wi-label block mb-1.5">Fat (g)</label>
          <input id={id('fat')} placeholder={placeholders ? '0' : undefined} type="number" inputMode="numeric" value={form.fat} onChange={set('fat')} className={`${LINE_INPUT} tabular-nums`} />
        </div>
      </div>
    </>
  )
}

function fileToBase64(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(reader.result.split(',')[1])
    reader.onerror = reject
    reader.readAsDataURL(file)
  })
}

/**
 * Collapsible micronutrient summary. Shows daily or monthly totals
 * against the RDA on the ruled lines. Only renders if at least one
 * logged entry has micronutrient data.
 */
function MicronutrientsCard({ logs, label }) {
  const [open, setOpen] = useState(false)
  const totals = useMemo(() => sumMicronutrients(logs), [logs])
  if (!totals) return null

  return (
    <section className="flex flex-col">
      <button
        type="button"
        onClick={() => setOpen(o => !o)}
        aria-expanded={open}
        className="w-full min-h-11 flex items-baseline justify-between gap-3 pb-1 border-b border-divider text-left"
      >
        <span className="flex items-baseline gap-2 min-w-0">
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.6} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"
            className="text-pen shrink-0 motion-safe:transition-transform" style={{ transform: open ? 'rotate(90deg)' : 'none' }}>
            <path d="M9 18l6-6-6-6" />
          </svg>
          <span className="nb-hand text-[28px]">Micronutrients</span>
        </span>
        <span className="shrink-0 text-[14px] text-muted">{label}</span>
      </button>

      {open && (
        <>
          <Group>
            {MICRO_KEYS.map(({ key, label: name, unit, rda, isLimit }) => {
              const val = Math.round(totals[key] || 0)
              const ratio = rda > 0 ? val / rda : 0
              const overLimit = isLimit && val > rda
              // Limits: sage while low, mustard near the limit, orange over
              // it (the bar turns orange by itself past 1). Nutrients to
              // reach just fill up in sage.
              const tone = isLimit && ratio > 0.8 ? 'mustard' : 'sage'
              return (
                <div key={key} className="py-2.5">
                  <div className="flex items-baseline justify-between gap-3">
                    <span className="text-[15px] font-semibold text-fg">{name}</span>
                    <span className="text-[14px] tabular-nums whitespace-nowrap">
                      <span className={`font-bold ${overLimit ? 'text-accent' : 'text-fg'}`}>{val.toLocaleString()}{unit}</span>
                      <span className="text-muted"> of {rda.toLocaleString()}{unit} {isLimit ? 'limit' : 'RDA'}</span>
                    </span>
                  </div>
                  <FillBar value={isLimit ? ratio : Math.min(1, ratio)} tone={tone} height={10} className="mt-1.5" />
                  {overLimit && <p className="nb-hand text-[19px] text-accent mt-1">over the limit</p>}
                </div>
              )
            })}
          </Group>
          <p className="text-[13px] text-muted mt-3">
            RDA = Recommended Daily Allowance. Limits (sugar, sodium, sat fat, cholesterol) are upper bounds — lower is better.
          </p>
        </>
      )}
    </section>
  )
}

/**
 * Renders the AI's per-item breakdown so the user can spot hallucinated
 * items, wrong portion sizes, or other over/under-estimation. Used in
 * two places:
 *   1. Add Food modal — `result` is the live AI response with items +
 *      micronutrients + confidence + _reconciled. Help text encourages
 *      edits that feed the corrections learning loop.
 *   2. Edit Food modal — `result` is reconstructed from the stored
 *      `entry.items` and `entry.micronutrients` JSON. Pass a custom
 *      `hint` so we don't claim corrections train the AI here.
 */
function AiBreakdown({ result, hint, defaultOpen = true }) {
  const [open, setOpen] = useState(defaultOpen)
  const lowConfidence = typeof result.confidence === 'number' && result.confidence < 0.6
  const reconciled = !!result._reconciled

  return (
    <div className="mb-6 rounded-[14px] border-[1.6px] border-dashed border-pen-soft bg-card px-4 py-1">
      <button
        type="button"
        onClick={() => setOpen(o => !o)}
        aria-expanded={open}
        className="w-full min-h-11 flex items-center justify-between gap-2 text-left"
      >
        <span className="nb-hand text-[22px]">How the AI worked it out</span>
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.6} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"
          className="text-pen shrink-0 motion-safe:transition-transform" style={{ transform: open ? 'rotate(90deg)' : 'none' }}>
          <path d="M9 18l6-6-6-6" />
        </svg>
      </button>

      {open && (
        <div className="pb-3">
          {(lowConfidence || reconciled) && (
            <div className="flex flex-wrap gap-1.5 mb-2">
              {lowConfidence && (
                <span className="rounded-full px-2.5 py-1 text-[12px] font-semibold bg-mustard-soft text-fg">
                  Low confidence ({Math.round((result.confidence || 0) * 100)}%)
                </span>
              )}
              {reconciled && (
                <span className="rounded-full px-2.5 py-1 text-[12px] font-semibold bg-card-2 text-muted tabular-nums">
                  Calories adjusted {result._reconciled.fromCalories} → {result._reconciled.toCalories}
                </span>
              )}
            </div>
          )}
          <Group>
            {result.items.map((it, i) => (
              <div key={i} className="flex items-center justify-between gap-3 py-2">
                <div className="min-w-0 flex-1">
                  <p className="text-[14.5px] font-semibold text-fg leading-snug">{it.name}</p>
                  {it.portion && <p className="text-[12.5px] text-muted mt-0.5">{it.portion}</p>}
                </div>
                <div className="shrink-0 text-right">
                  <p className="text-[14.5px] font-bold text-fg tabular-nums">{Math.round(it.calories || 0)} kcal</p>
                  {(it.protein_g != null || it.carbs_g != null || it.fat_g != null) && (
                    <p className="text-[12px] text-muted tabular-nums mt-0.5">
                      P {Math.round(it.protein_g || 0)} · C {Math.round(it.carbs_g || 0)} · F {Math.round(it.fat_g || 0)}
                    </p>
                  )}
                </div>
              </div>
            ))}
          </Group>
          {/* Inline micronutrient preview */}
          {result.micronutrients && typeof result.micronutrients === 'object' && (
            <div className="mt-3 rounded-[10px] bg-card-2 px-3 py-2.5">
              <p className="wi-label mb-1">Estimated micronutrients</p>
              <div className="flex flex-wrap gap-x-3 gap-y-1">
                {MICRO_KEYS.map(({ key, label: name, unit }) => {
                  const v = result.micronutrients[key]
                  if (v == null || v === 0) return null
                  return (
                    <span key={key} className="text-[12.5px] text-muted">
                      {name} <span className="font-semibold text-fg tabular-nums">{Math.round(v)}{unit}</span>
                    </span>
                  )
                })}
              </div>
            </div>
          )}
          <p className="nb-hand text-[18px] text-pen-2 mt-2.5">
            {hint || 'If anything looks wrong, edit the totals below — your corrections teach the AI over time.'}
          </p>
        </div>
      )}
    </div>
  )
}
