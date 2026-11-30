/* ---------- Boot screen: the logo in the middle while the app starts ---------- */
const BOOT_T0 = performance.now();
const BOOT_FAST = navigator.webdriver && !/[?&]splash\b/.test(location.search);
function bootDone() {
  const el = $('#boot');
  if (!el || el.classList.contains('out')) return;
  if (BOOT_FAST) { el.remove(); return; }
  const wait = Math.max(0, 1600 - (performance.now() - BOOT_T0));
  setTimeout(() => { el.classList.add('out'); setTimeout(() => el.remove(), 600); }, wait);
}
boot().finally(bootDone);
