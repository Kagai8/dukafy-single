export function renderSimulatorPage() {
    return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Duka-Fy cash drawer simulator</title>
<style>
  :root {
    --bg: #0c1511;
    --panel: #12201a;
    --line: #22352b;
    --text: #e7f1eb;
    --muted: #8fa79a;
    --primary: #34d399;
    --danger: #f87171;
  }
  * { box-sizing: border-box; }
  body {
    margin: 0;
    min-height: 100vh;
    background: radial-gradient(1200px 600px at 50% -10%, #16352a 0%, var(--bg) 55%);
    color: var(--text);
    font-family: ui-sans-serif, system-ui, -apple-system, "Segoe UI", sans-serif;
    display: grid;
    place-items: center;
    padding: 24px;
  }
  .shell { width: min(720px, 100%); }
  header { display: flex; align-items: center; justify-content: space-between; gap: 16px; margin-bottom: 18px; }
  h1 { font-size: 20px; margin: 0 0 4px; letter-spacing: -0.02em; }
  p.sub { margin: 0; color: var(--muted); font-size: 13px; }
  .chips { display: flex; gap: 8px; flex-wrap: wrap; }
  .chip {
    display: inline-flex; align-items: center; gap: 6px;
    border: 1px solid var(--line); background: var(--panel);
    border-radius: 999px; padding: 5px 10px; font-size: 11px; color: var(--muted);
  }
  .dot { width: 6px; height: 6px; border-radius: 999px; background: var(--primary); }
  .card {
    background: var(--panel); border: 1px solid var(--line);
    border-radius: 20px; padding: 28px; box-shadow: 0 30px 80px rgba(0,0,0,.35);
  }
  .drawer-stage { position: relative; height: 210px; display: grid; place-items: end center; overflow: hidden; border-radius: 14px; background: linear-gradient(180deg, rgba(52,211,153,.06), transparent 65%); }
  .cabinet { width: min(360px, 90%); height: 120px; background: #0a120e; border: 1px solid #1d3127; border-radius: 12px 12px 4px 4px; position: relative; }
  .slot { position: absolute; inset: 10px 12px auto; height: 10px; background: #050a07; border-radius: 6px; box-shadow: inset 0 2px 6px #000; }
  .tray {
    position: absolute; left: 16px; right: 16px; top: 20px; height: 92px;
    background: linear-gradient(180deg, #16241d, #0f1b15);
    border: 1px solid #294437; border-radius: 8px;
    transform: translateY(0); transition: transform .35s cubic-bezier(.2,.9,.25,1.2);
    display: grid; place-items: center;
  }
  .tray::before {
    content: ""; width: 64px; height: 8px; border-radius: 999px;
    background: #2c4538; box-shadow: 0 2px 0 #0b1510;
  }
  .open .tray { transform: translateY(72px); }
  .glow {
    position: absolute; bottom: 0; left: 50%; width: 260px; height: 120px;
    transform: translateX(-50%); background: radial-gradient(closest-side, rgba(52,211,153,.28), transparent);
    opacity: 0; transition: opacity .3s ease; pointer-events: none;
  }
  .open .glow { opacity: 1; }
  .status { margin-top: 18px; text-align: center; font-size: 13px; color: var(--muted); min-height: 20px; }
  .status strong { color: var(--text); }
  .list { margin-top: 22px; border-top: 1px solid var(--line); }
  .row { display: flex; align-items: center; justify-content: space-between; gap: 12px; padding: 11px 2px; border-bottom: 1px solid rgba(34,53,43,.55); font-size: 12.5px; }
  .row:last-child { border-bottom: 0; }
  .meta { color: var(--muted); font-size: 11.5px; }
  .ok { color: var(--primary); font-weight: 600; }
  .fail { color: var(--danger); font-weight: 600; }
  .empty { padding: 18px 2px; color: var(--muted); font-size: 12.5px; }
  code { font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-size: 11px; color: #b9d6c6; }
</style>
</head>
<body>
<div class="shell">
  <header>
    <div>
      <h1>Cash drawer simulator</h1>
      <p class="sub">Tickets signed by the till open this virtual drawer. No printer needed.</p>
    </div>
    <div class="chips">
      <span class="chip"><span class="dot"></span><span id="health">bridge online</span></span>
      <span class="chip" id="mode">simulator</span>
    </div>
  </header>

  <div class="card">
    <div class="drawer-stage" id="stage">
      <div class="glow"></div>
      <div class="cabinet">
        <div class="slot"></div>
        <div class="tray"></div>
      </div>
    </div>
    <div class="status" id="status">Waiting for a sale. Run a POS checkout to see the drawer open.</div>
    <div class="list" id="list"><div class="empty">No opens yet.</div></div>
  </div>
</div>
<script>
(function () {
  var lastId = null;
  var timer = null;
  var stage = document.getElementById('stage');
  var statusEl = document.getElementById('status');
  var listEl = document.getElementById('list');

  function openDrawer(command) {
    stage.classList.add('open');
    if (timer) clearTimeout(timer);
    timer = setTimeout(function () { stage.classList.remove('open'); }, 1600);
    statusEl.innerHTML = 'Opened for receipt <strong>' + (command.receipt || 'test') + '</strong> via ' + command.transport + '.';
  }

  function render(opens) {
    if (!opens || opens.length === 0) {
      listEl.innerHTML = '<div class="empty">No opens yet.</div>';
      return;
    }

    listEl.innerHTML = opens.map(function (item) {
      var time = new Date(item.at).toLocaleTimeString();
      var result = item.ok ? '<span class="ok">opened</span>' : '<span class="fail">failed</span>';
      var detail = item.ok ? (item.device || item.transport) : (item.error || 'failed');

      return '<div class="row"><div><div>' + (item.receipt || 'Test ticket') + '</div>' +
        '<div class="meta">' + time + ' &middot; <code>' + detail + '</code></div></div>' +
        '<div>' + result + '</div></div>';
    }).join('');
  }

  function poll() {
    fetch('/state', { headers: { Accept: 'application/json' } })
      .then(function (response) { return response.json(); })
      .then(function (data) {
        var opens = data.opens || [];
        var newest = opens.length ? opens[0].id : 0;

        if (lastId === null) {
          lastId = newest;
        } else if (newest > lastId) {
          lastId = newest;
          if (opens[0].ok) openDrawer(opens[0]);
        }

        render(opens);
      })
      .catch(function () {
        document.getElementById('health').textContent = 'bridge offline';
      });
  }

  fetch('/health').then(function (response) { return response.json(); }).then(function (data) {
    document.getElementById('mode').textContent = data.transport + (data.locked ? ' (locked)' : '');
    document.getElementById('health').textContent = data.hostname || 'bridge online';
  }).catch(function () {});

  poll();
  setInterval(poll, 1200);
})();
</script>
</body>
</html>`;
}
