// Open the + sheet ("Log something") on a given type from anywhere:
// openQuickAdd('weight'). App.jsx listens for the event.
export function openQuickAdd(type) {
  window.dispatchEvent(new CustomEvent('vita:quick-add', { detail: { type } }))
}
