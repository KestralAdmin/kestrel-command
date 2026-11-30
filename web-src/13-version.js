/* ---------- Version: every update to the platform gets the next number ---------- */
// The deploy writes the number into index.html and lists recent updates in version.json.
const VERSION = (() => { const m = document.querySelector('meta[name="kestrel-version"]'); const v = m ? Number(m.content) : 0; return v > 0 ? v : null; })();
const VER = { latest: VERSION, info: null, checked: 0 };
function versionLabel() { return VERSION ? 'Version ' + VERSION : 'Development copy'; }
async function loadVersionInfo() {
  VER.checked = now();
  const r = await fetch('version.json?nc=' + Date.now(), { cache: 'no-store' });
  if (!r.ok) throw new Error('No update list in this copy.');
  VER.info = await r.json();
  return VER.info;
}
async function checkVersion() {
  if (!VERSION) return;
  try {
    const j = await loadVersionInfo();
    if (j.version > VERSION && VER.latest !== j.version) { VER.latest = j.version; showUpdateBar(); }
  } catch (e) { /* offline or between deploys: try again later */ }
}
function showUpdateBar() {
  let el = $('#updatebar');
  if (!el) { el = document.createElement('div'); el.id = 'updatebar'; el.className = 'updatebar glass'; el.setAttribute('role', 'status'); document.body.appendChild(el); }
  el.innerHTML = '<span class="ub-ic">' + icon('sync') + '</span><span class="grow"><b>Version ' + esc(VER.latest) + ' is ready.</b> <span class="s">Reload to get the latest.</span></span><button class="btn sm primary" data-act="reloadApp">Reload</button>';
}
async function updatesSheet() {
  closePop();
  let info = VER.info;
  if (!info) { try { info = await loadVersionInfo(); } catch (e) { info = null; } }
  const list = info && info.updates && info.updates.length
    ? '<div class="timeline">' + info.updates.map(u => '<div class="tl"><i></i><div><b>Version ' + esc(u.version) + '</b> <span class="s">' + esc(fDT(u.date)) + '</span>' + (u.version === VERSION ? ' <span class="pill o">You’re on this one</span>' : '') + '<div class="s" style="margin-top:4px">' + esc(u.message) + '</div></div></div>').join('') + '</div>'
    : '<p class="muted">The list of updates appears here once this copy is deployed from GitHub.</p>';
  openSheet(sheet('Updates', esc(versionLabel()) + (info && info.version > (VERSION || 0) ? ' · version ' + esc(info.version) + ' is ready, reload to get it' : ''), '<p class="muted">Every change to Kestrel Command gets the next version number. The newest is at the top.</p>' + list, '<button class="btn" data-act="close">Close</button>'), { label: 'Updates' });
}
Object.assign(ACT, {
  reloadApp: () => location.reload(),
  openUpdates: () => updatesSheet()
});
setInterval(checkVersion, 5 * 60000);
document.addEventListener('visibilitychange', () => { if (!document.hidden && now() - VER.checked > 60000) checkVersion(); });
checkVersion();
