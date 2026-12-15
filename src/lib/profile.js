// Open the profile sheet (account, password, sign out) from anywhere:
// the avatar on Today and Vision, the name in the desktop sidebar.
// App.jsx listens for the event.
export function openProfile() {
  window.dispatchEvent(new CustomEvent('vita:profile'))
}
