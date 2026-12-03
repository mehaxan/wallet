// Applies the saved theme before Angular starts, so light-theme users see no dark flash.
try {
  const t = localStorage.getItem('wl-theme');
  if (t === 'light' || (t === 'system' && matchMedia('(prefers-color-scheme: light)').matches)) document.documentElement.dataset.theme = 'light';
} catch {
  // storage blocked
}
