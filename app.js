/* RUN DATE · app.js
   Enlaces NFC:  ?nfc=start&k=CLAVE   y   ?nfc=finish&k=CLAVE
   Vistas:       #home (defecto) · #ranking · #me
*/
(() => {
  const CFG = window.RUNDATE_CONFIG || {};
  const DEMO = !CFG.supabaseUrl;
  const $app = document.getElementById("app");
  const TOKEN_KEY = "rundate_token";
  const ACTIVE_KEY = "rundate_active";

  // ------------------------------------------------------------------
  // Backend: Supabase (RPC por HTTP) o DEMO (localStorage)
  // ------------------------------------------------------------------
  const PENDING_KEY = "rundate_pending";
  const BASE_URL = location.origin + location.pathname;

  async function rpcRemote(fn, args = {}, userJwt = null) {
    const key = CFG.supabaseAnonKey;
    const headers = { apikey: key, "Content-Type": "application/json" };
    if (userJwt) headers.Authorization = `Bearer ${userJwt}`;
    else if (!key.startsWith("sb_")) headers.Authorization = `Bearer ${key}`;
    const res = await fetch(`${CFG.supabaseUrl.replace(/\/$/, "")}/rest/v1/rpc/${fn}`, {
      method: "POST", headers, body: JSON.stringify(args),
    });
    const data = await res.json().catch(() => null);
    if (!res.ok) throw new Error((data && (data.message || data.hint)) || "network");
    return data;
  }

  const demo = (() => {
    const D = CFG.demo || {};
    const load = () => JSON.parse(localStorage.getItem("rundate_demo_db") || "null") || seed();
    const save = (db) => localStorage.setItem("rundate_demo_db", JSON.stringify(db));
    const month = () => new Date().toLocaleString("sv-SE", { timeZone: "Europe/Madrid" }).slice(0, 7);
    const uid = () => (crypto.randomUUID ? crypto.randomUUID() : String(Math.random()).slice(2));
    function seed() {
      const m = month();
      const fake = [
        ["Laia", 7.9], ["Marc", 8.6], ["Nora", 9.1], ["Pau", 9.4], ["Júlia", 10.2],
        ["Àlex", 10.6], ["Clara", 11.3], ["Biel", 12.4], ["Sofia", 13.8],
      ];
      const db = { runners: [], attempts: [] };
      fake.forEach(([name, min], i) => {
        const id = uid();
        db.runners.push({ id, name, email: `${name}@demo`, strava: i % 2 ? null : "https://www.strava.com/athletes/0", token: uid() });
        const n = 1 + (i % 3);
        for (let j = 0; j < n; j++) {
          const ms = Math.round((min + j * 0.4 + Math.random() * 0.3) * 60000);
          db.attempts.push({ id: uid(), runner_id: id, month: m, started_at: new Date(Date.now() - 86400000 * (j + 1)).toISOString(), duration_ms: ms, status: "finished" });
        }
      });
      save(db); return db;
    }
    const me = (db, token) => { const r = db.runners.find((x) => x.token === token); if (!r) throw new Error("unknown_runner"); return r; };
    const api = {
      public_info: () => ({ course_name: D.courseName, distance_m: D.distanceM, month: month(), server_now: new Date().toISOString() }),
      register_anon: ({ p_name, p_strava }) => {
        const db = load();
        const r = { id: uid(), name: p_name.trim(), strava: p_strava || null, token: uid() };
        db.runners.push(r); save(db);
        return { token: r.token, id: r.id, name: r.name, strava: r.strava, has_google: false };
      },
      update_profile: ({ p_token, p_name, p_strava }) => { const db = load(); const r = me(db, p_token); r.name = p_name.trim(); r.strava = p_strava || null; save(db); return r; },
      start_run: ({ p_token, p_key }) => {
        const db = load(); const r = me(db, p_token);
        if (p_key !== D.startKey) throw new Error("bad_key");
        db.attempts.forEach((a) => { if (a.runner_id === r.id && a.status === "running") a.status = "abandoned"; });
        const a = { id: uid(), runner_id: r.id, month: month(), started_at: new Date().toISOString(), status: "running" };
        db.attempts.push(a); save(db);
        return { attempt_id: a.id, started_at: a.started_at, server_now: new Date().toISOString() };
      },
      finish_run: ({ p_token, p_key }) => {
        const db = load(); const r = me(db, p_token);
        if (p_key !== D.finishKey) throw new Error("bad_key");
        const a = db.attempts.filter((x) => x.runner_id === r.id && x.status === "running").sort((x, y) => y.started_at.localeCompare(x.started_at))[0];
        if (!a) throw new Error("no_active_run");
        const ms = Date.now() - new Date(a.started_at).getTime();
        if (ms > 7200000) { a.status = "abandoned"; save(db); throw new Error("run_expired"); }
        if (ms < D.minPaceSKm * D.distanceM && !window.RUNDATE_DEMO_ALLOW_FAST) throw new Error("too_fast");
        Object.assign(a, { status: "finished", duration_ms: ms, finished_at: new Date().toISOString() }); save(db);
        const mine = db.attempts.filter((x) => x.runner_id === r.id && x.month === a.month && x.status === "finished");
        const best = Math.min(...mine.map((x) => x.duration_ms));
        const board = api.leaderboard({ p_month: a.month });
        return { duration_ms: ms, distance_m: D.distanceM, best_ms: best, is_best: ms === best, attempts: mine.length, rank: board.filter((b) => b.best_ms < best).length + 1, total: board.length, month: a.month };
      },
      cancel_run: ({ p_token }) => { const db = load(); const r = me(db, p_token); db.attempts.forEach((a) => { if (a.runner_id === r.id && a.status === "running") a.status = "abandoned"; }); save(db); },
      get_me: ({ p_token }) => {
        const db = load(); const r = me(db, p_token);
        const act = db.attempts.find((a) => a.runner_id === r.id && a.status === "running" && Date.now() - new Date(a.started_at) < 7200000);
        return { id: r.id, name: r.name, strava: r.strava, has_google: false, server_now: new Date().toISOString(),
          active: act ? { attempt_id: act.id, started_at: act.started_at } : null,
          attempts: db.attempts.filter((a) => a.runner_id === r.id && a.status === "finished").sort((x, y) => y.started_at.localeCompare(x.started_at)) };
      },
      leaderboard: ({ p_month } = {}) => {
        const db = load(); const m = p_month || month(); const best = {};
        db.attempts.filter((a) => a.month === m && a.status === "finished").forEach((a) => {
          const b = best[a.runner_id] || (best[a.runner_id] = { best_ms: Infinity, attempts: 0 });
          b.best_ms = Math.min(b.best_ms, a.duration_ms); b.attempts++;
        });
        return Object.entries(best).map(([id, b]) => { const r = db.runners.find((x) => x.id === id); return { id, name: r.name, strava: r.strava, ...b }; }).sort((a, b) => a.best_ms - b.best_ms);
      },
    };
    return api;
  })();

  async function rpc(fn, args) {
    if (!DEMO) return rpcRemote(fn, args);
    await new Promise((r) => setTimeout(r, 180));
    return demo[fn](args || {});
  }

  // ------------------------------------------------------------------
  // Utilidades
  // ------------------------------------------------------------------
  const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const getToken = () => localStorage.getItem(TOKEN_KEY);
  const setToken = (t) => localStorage.setItem(TOKEN_KEY, t);

  function fmtTime(ms, tenths = true) {
    if (ms == null) return "—";
    const t = Math.max(0, ms);
    const h = Math.floor(t / 3600000), m = Math.floor((t % 3600000) / 60000), s = Math.floor((t % 60000) / 1000), d = Math.floor((t % 1000) / 100);
    const ss = String(s).padStart(2, "0");
    if (h) return `${h}:${String(m).padStart(2, "0")}:${ss}`;
    return tenths ? `${m}:${ss}.${d}` : `${m}:${ss}`;
  }
  const paceSec = (ms, distM) => ms / 1000 / (distM / 1000);
  function fmtPace(ms, distM) {
    const p = Math.round(paceSec(ms, distM));
    return `${Math.floor(p / 60)}:${String(p % 60).padStart(2, "0")}`;
  }
  const kmh = (ms, distM) => ((distM / 1000) / (ms / 3600000)).toFixed(1);
  const monthLabel = (m) => { const [y, mo] = m.split("-"); const s = new Date(+y, +mo - 1, 1).toLocaleDateString("es-ES", { month: "long", year: "numeric" }); return s.charAt(0).toUpperCase() + s.slice(1); };
  const colorFor = (str) => ["#C6FF3D", "#2DE2C5", "#FF6B4A", "#FFD23F", "#9B8CFF"][[...String(str)].reduce((a, c) => a + c.charCodeAt(0), 0) % 5];
  const initials = (n) => n.trim().split(/\s+/).map((w) => w[0]).slice(0, 2).join("").toUpperCase();

  function normalizeStrava(v) {
    v = (v || "").trim();
    if (!v) return "";
    if (/^\d+$/.test(v)) return `https://www.strava.com/athletes/${v}`;
    // Enlace de "Compartir perfil" de la app (puede venir con texto delante): https://strava.app.link/XXXX
    const app = v.match(/strava\.app\.link\/[A-Za-z0-9_-]+/i);
    if (app) return `https://${app[0]}`;
    const m = v.match(/strava\.com\/(athletes\/\d+|[a-z0-9_-]+(\/[a-z0-9_-]+)?)/i);
    if (m) return `https://www.${m[0]}`;
    return null; // inválido
  }

  const ERRORS = {
    unknown_runner: "No te encontramos en este móvil. Vuelve a entrar.",
    google_cancelled: "No se pudo entrar con Google. Prueba otra vez o entra solo con tu nombre.",
    not_authenticated: "La sesión de Google ha caducado. Vuelve a pulsar «Continuar con Google».",
    bad_key: "Este enlace NFC no es válido. Acerca el móvil a la etiqueta oficial.",
    no_active_run: "No tienes ninguna salida activa. Empieza tocando la etiqueta del Hotel Vela.",
    run_expired: "Tu salida caducó (más de 2 horas). Vuelve a empezar en el Hotel Vela.",
    too_fast: "Demasiado rápido para ser verdad 😅 Ese tiempo no cuenta.",
    network: "Sin conexión. Revisa los datos móviles y vuelve a tocar la etiqueta.",
  };
  const errMsg = (e) => ERRORS[e.message] || ERRORS[Object.keys(ERRORS).find((k) => String(e.message).includes(k))] || `Algo ha fallado: ${e.message}`;

  let INFO = null;
  async function info() { if (!INFO) INFO = await rpc("public_info"); return INFO; }

  let tick = null;
  const stopTick = () => { if (tick) cancelAnimationFrame(tick); tick = null; };
  const render = (html) => { stopTick(); $app.innerHTML = html; window.scrollTo(0, 0); };
  const loading = (txt = "Cargando…") => render(`<div class="timer-wrap muted">${txt}</div>`);

  // ------------------------------------------------------------------
  // Bloques reutilizables
  // ------------------------------------------------------------------
  const courseCard = (i) => `
    <div class="card">
      <div class="course"><span class="dot start"></span><span class="line"></span><span class="dot end"></span></div>
      <div class="course-labels"><span>🏨 Hotel Vela</span><span>Final Passeig Marítim 🏁</span></div>
      <div class="course-km">${(i.distance_m / 1000).toFixed(1).replace(".", ",")} km <span class="muted" style="font-size:15px;font-style:normal;font-weight:600">· carrera de ${monthLabel(i.month).toLowerCase()}</span></div>
    </div>`;

  function boardHtml(rows, distM, meId, limit = 50) {
    if (!rows.length) return `<p class="empty">Nadie ha corrido todavía este mes.<br>¡El primer puesto es tuyo! 🥇</p>`;
    return `<ol class="board">${rows.slice(0, limit).map((r, i) => `
      <li class="${r.id === meId ? "me" : ""}">
        <span class="pos">${i + 1}</span>
        <div>
          <div class="name">${esc(r.name)}${r.strava ? ` <a class="strava-link" href="${esc(r.strava)}" target="_blank" rel="noopener">Strava</a>` : ""}</div>
          <div class="sub">${r.attempts} ${r.attempts === 1 ? "intento" : "intentos"}</div>
        </div>
        <div class="time">${fmtTime(r.best_ms)}<small>${fmtPace(r.best_ms, distM)} /km</small></div>
      </li>`).join("")}</ol>`;
  }

  function buddiesHtml(rows, distM, meId) {
    const mine = rows.find((r) => r.id === meId);
    if (!mine) return "";
    const myPace = paceSec(mine.best_ms, distM);
    const list = rows.filter((r) => r.id !== meId)
      .map((r) => ({ ...r, diff: paceSec(r.best_ms, distM) - myPace }))
      .filter((r) => Math.abs(r.diff) <= 25)
      .sort((a, b) => Math.abs(a.diff) - Math.abs(b.diff)).slice(0, 5);
    return `
      <div class="card">
        <h2>Tu gente 🤝</h2>
        <p class="muted" style="margin-top:-4px">Corredores a tu ritmo (±25 s/km). Síguelos en Strava y quedad para correr juntos.</p>
        ${list.length ? `<div class="buddies">${list.map((r) => `
          <div class="buddy">
            <div class="avatar" style="background:${colorFor(r.name)}">${esc(initials(r.name))}</div>
            <div class="info"><b>${esc(r.name)}</b>
              <span class="muted" style="font-size:13px">${fmtPace(r.best_ms, distM)} /km · ${Math.abs(r.diff) < 1 ? "mismo ritmo" : `${Math.round(Math.abs(r.diff))}s ${r.diff < 0 ? "más rápido" : "más lento"}`}</span></div>
            ${r.strava ? `<a class="btn btn-strava" href="${esc(r.strava)}" target="_blank" rel="noopener">Seguir</a>` : `<span class="muted" style="font-size:12px">sin Strava</span>`}
          </div>`).join("")}</div>` : `<p class="empty">Aún no hay nadie a tu ritmo. ¡Comparte la carrera y trae a tu gente!</p>`}
      </div>`;
  }

  const GOOGLE_SVG = `<svg width="20" height="20" viewBox="0 0 48 48" aria-hidden="true"><path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.4-.4-3.5z"/><path fill="#FF3D00" d="M6.3 14.7l6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z"/><path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-7.9l-6.5 5C9.5 39.6 16.2 44 24 44z"/><path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.4-.4-3.5z"/></svg>`;

  const googleButton = (label = "Continuar con Google") =>
    DEMO ? "" : `<button type="button" class="btn btn-google" data-google>${GOOGLE_SVG}<span>${label}</span></button>`;

  // Redirige a Google (vía Supabase Auth). Al volver, route() termina el login y retoma "pending".
  async function goGoogle(pending) {
    const base = CFG.supabaseUrl.replace(/\/$/, "");
    // Si Google no está activado en Supabase, avisamos en vez de mandar a una página de error
    try {
      const s = await fetch(`${base}/auth/v1/settings`, { headers: { apikey: CFG.supabaseAnonKey } }).then((r) => r.json());
      if (!s.external || !s.external.google) {
        alert("El acceso con Google aún no está disponible. De momento entra solo con tu nombre 🙂");
        return;
      }
    } catch { /* sin conexión: lo intentamos igualmente */ }
    localStorage.setItem(PENDING_KEY, JSON.stringify(pending || {}));
    location.href = `${base}/auth/v1/authorize?provider=google&redirect_to=${encodeURIComponent(BASE_URL)}`;
  }

  function registerForm(title, sub, cta) {
    return `
      <span class="kicker">${DEMO ? "Demo" : "Nuevo corredor"}</span>
      <h1 class="display">${title}</h1>
      <p class="lead">${sub}</p>
      <form id="reg" autocomplete="on">
        <label>Tu nombre<input name="name" required minlength="2" maxlength="40" autocomplete="given-name" placeholder="Ej: Laia"></label>
        <label>Tu Strava (opcional)<input name="strava" autocomplete="off" placeholder="Pega aquí tu enlace de Strava"><span class="hint">En la app de Strava: tu perfil → Compartir → Copiar enlace. Así la gente de tu ritmo te podrá seguir.</span></label>
        <div id="err"></div>
        <button class="btn btn-primary" type="submit">${cta}</button>
        ${DEMO ? "" : `<div class="or"><span>o</span></div>
        ${googleButton()}
        <p class="hint center" style="margin:0">Con Google guardas tu historial aunque cambies de móvil. Sin Google, tu cuenta vive en este móvil.</p>`}
      </form>`;
  }

  function bindGoogle(pending) {
    document.querySelectorAll("[data-google]").forEach((b) => (b.onclick = () => {
      const f = document.getElementById("reg");
      const extra = f ? { name: f.name.value.trim(), strava: normalizeStrava(f.strava.value) || null } : {};
      goGoogle({ ...pending, ...extra });
    }));
  }

  function bindRegister(onDone, pending = {}) {
    const f = document.getElementById("reg");
    bindGoogle(pending);
    f.addEventListener("submit", async (ev) => {
      ev.preventDefault();
      const btn = f.querySelector("button[type=submit]"); const err = document.getElementById("err");
      const fd = new FormData(f); const strava = normalizeStrava(fd.get("strava"));
      if (strava === null) { err.innerHTML = `<div class="error">Ese enlace no es de Strava. En la app de Strava ve a tu perfil → Compartir → Copiar enlace, y pégalo aquí (o déjalo vacío).</div>`; return; }
      btn.disabled = true; err.innerHTML = "";
      try {
        const r = await rpc("register_anon", { p_name: fd.get("name"), p_strava: strava || null });
        setToken(r.token);
        await onDone(r);
      } catch (e) { err.innerHTML = `<div class="error">${errMsg(e)}</div>`; btn.disabled = false; }
    });
  }

  // Vuelta de Google: #access_token=...  o  #error=...
  async function finishGoogleLogin() {
    const h = new URLSearchParams(location.hash.slice(1));
    const pending = JSON.parse(localStorage.getItem(PENDING_KEY) || "{}");
    localStorage.removeItem(PENDING_KEY);
    history.replaceState(null, "", BASE_URL);
    if (h.get("error")) throw new Error("google_cancelled");
    loading("Entrando con Google…");
    const r = await rpcRemote("google_login", { p_token: getToken(), p_name: pending.name || null, p_strava: pending.strava || null }, h.get("access_token"));
    setToken(r.token);
    if (pending.nfc === "start") return nfcStart(pending.k);
    if (pending.nfc === "finish") return nfcFinish(pending.k);
    location.hash = "me";
  }

  // ------------------------------------------------------------------
  // Pantallas
  // ------------------------------------------------------------------
  async function viewHome() {
    loading();
    const [i, rows] = await Promise.all([info(), rpc("leaderboard", {})]);
    let me = null;
    if (getToken()) { try { me = await rpc("get_me", { p_token: getToken() }); } catch { /* token viejo */ } }
    if (me && me.active) return viewRunning(me.active.started_at, me.server_now);
    render(`
      <span class="kicker">Carrera de ${monthLabel(i.month).toLowerCase()}</span>
      <h1 class="display">Toca.<br><em>Corre.</em><br>Toca.</h1>
      <p class="lead">Una carrera fija en la Barceloneta. Acerca el móvil a la etiqueta NFC del Hotel Vela, corre hasta el final del paseo marítimo y vuelve a acercarlo. Sin apps. Sin GPS.</p>
      ${courseCard(i)}
      <div class="card">
        <h2>Cómo funciona</h2>
        <ol class="steps">
          <li><div><b>Toca la NFC del Hotel Vela</b><span class="muted">La primera vez pones tu nombre (y tu Strava si quieres). Arranca el crono.</span></div></li>
          <li><div><b>Corre hasta el final del paseo</b><span class="muted">Puedes bloquear el móvil o quedarte sin batería: el crono está en el servidor.</span></div></li>
          <li><div><b>Toca la NFC de meta</b><span class="muted">Tiempo, ritmo, puesto y la gente que corre como tú.</span></div></li>
        </ol>
      </div>
      ${me ? buddiesHtml(rows, i.distance_m, me.id) : ""}
      <div class="card">
        <h2>Top del mes 🏆</h2>
        ${boardHtml(rows, i.distance_m, me && me.id, 10)}
        ${rows.length > 10 ? `<a class="btn btn-ghost" href="#ranking" style="margin-top:12px">Ver ranking completo</a>` : ""}
      </div>
      <p class="muted center" style="margin-top:20px">Intentos ilimitados. Cuenta tu mejor tiempo. Cada mes, ranking nuevo.</p>
    `);
  }

  async function viewRanking() {
    loading();
    const i = await info();
    const params = new URLSearchParams(location.hash.split("?")[1] || "");
    const month = params.get("m") || i.month;
    const rows = await rpc("leaderboard", { p_month: month });
    let meId = null;
    if (getToken()) { try { meId = (await rpc("get_me", { p_token: getToken() })).id; } catch {} }
    const [y, m] = month.split("-").map(Number);
    const prev = new Date(y, m - 2, 1), next = new Date(y, m, 1);
    const key = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
    render(`
      <span class="kicker">Ranking</span>
      <h1 class="display">${esc(monthLabel(month))}</h1>
      <div class="row">
        <a class="btn btn-ghost" href="#ranking?m=${key(prev)}">← Anterior</a>
        ${month < i.month ? `<a class="btn btn-ghost" href="#ranking?m=${key(next)}">Siguiente →</a>` : ""}
      </div>
      <div class="card">${boardHtml(rows, i.distance_m, meId, 500)}</div>
      ${meId ? buddiesHtml(rows, i.distance_m, meId) : ""}
    `);
  }

  async function viewMe() {
    loading();
    const i = await info();
    if (!getToken()) {
      render(registerForm("Únete", "Crea tu perfil de corredor. Luego solo tienes que tocar la etiqueta del Hotel Vela.", "Crear perfil"));
      return bindRegister(() => viewMe(), { view: "me" });
    }
    let me;
    try { me = await rpc("get_me", { p_token: getToken() }); }
    catch (e) { localStorage.removeItem(TOKEN_KEY); return viewMe(); }
    const thisMonth = me.attempts.filter((a) => a.month === i.month);
    const best = thisMonth.length ? Math.min(...thisMonth.map((a) => a.duration_ms)) : null;
    const allBest = me.attempts.length ? Math.min(...me.attempts.map((a) => a.duration_ms)) : null;
    render(`
      <span class="kicker">Mi perfil</span>
      <h1 class="display">${esc(me.name)}</h1>
      ${me.active ? `<div class="card lime"><b>Tienes una carrera en marcha.</b><div class="row"><a class="btn btn-ghost" style="border-color:var(--navy);color:var(--navy)" href="#run">Ver crono</a></div></div>` : ""}
      ${!DEMO && !me.has_google ? `<div class="card"><b>Guarda tu cuenta</b><p class="muted" style="margin:6px 0 12px">Ahora tu historial solo vive en este móvil. Vincúlalo a Google para no perderlo nunca.</p>${googleButton("Guardar con Google")}</div>` : ""}
      ${!DEMO && me.has_google ? `<p class="muted" style="margin-top:10px;font-size:13px">✓ Cuenta guardada con Google</p>` : ""}
      <div class="card">
        <div class="stats">
          <div class="stat"><b>${fmtTime(best, false)}</b><span>Mejor del mes</span></div>
          <div class="stat"><b>${thisMonth.length}</b><span>Intentos mes</span></div>
          <div class="stat"><b>${best ? fmtPace(best, i.distance_m) : "—"}</b><span>Ritmo /km</span></div>
        </div>
        <p class="muted center" style="margin:12px 0 0;font-size:13px">Récord personal: <b style="color:var(--sand)">${fmtTime(allBest)}</b> · ${me.attempts.length} ${me.attempts.length === 1 ? "carrera" : "carreras"} en total</p>
      </div>
      <div class="card">
        <h2>Historial</h2>
        ${me.attempts.length ? `<ul class="history">${me.attempts.map((a) => `
          <li class="${a.duration_ms === best && a.month === i.month ? "best" : ""}">
            <span>${new Date(a.started_at).toLocaleString("es-ES", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}</span>
            <span>${fmtTime(a.duration_ms)} · ${fmtPace(a.duration_ms, i.distance_m)}/km${a.duration_ms === best && a.month === i.month ? " ⭐" : ""}</span>
          </li>`).join("")}</ul>` : `<p class="empty">Aún no has corrido. Ve al Hotel Vela y toca la etiqueta 🏃</p>`}
      </div>
      <div class="card">
        <h2>Editar perfil</h2>
        <form id="edit">
          <label>Nombre<input name="name" required minlength="2" maxlength="40" value="${esc(me.name)}"></label>
          <label>Strava<input name="strava" value="${esc(me.strava || "")}" placeholder="Pega aquí tu enlace de Strava"></label>
          <div id="err"></div>
          <button class="btn btn-primary" type="submit">Guardar</button>
        </form>
        <button id="logout" class="btn btn-ghost" style="margin-top:12px">Cerrar sesión en este móvil</button>
      </div>
    `);
    document.getElementById("edit").addEventListener("submit", async (ev) => {
      ev.preventDefault(); const fd = new FormData(ev.target); const s = normalizeStrava(fd.get("strava"));
      const err = document.getElementById("err");
      if (s === null) { err.innerHTML = `<div class="error">Enlace de Strava no válido.</div>`; return; }
      try { await rpc("update_profile", { p_token: getToken(), p_name: fd.get("name"), p_strava: s || null }); viewMe(); }
      catch (e) { err.innerHTML = `<div class="error">${errMsg(e)}</div>`; }
    });
    bindGoogle({ view: "me" });
    document.getElementById("logout").onclick = () => {
      const msg = me.has_google ? "¿Cerrar sesión? Podrás volver a entrar con Google." : "Tu cuenta no está guardada con Google: si cierras sesión perderás tu historial en este móvil. ¿Seguro?";
      if (confirm(msg)) { localStorage.removeItem(TOKEN_KEY); viewMe(); }
    };
  }

  // ---- NFC SALIDA ----
  async function nfcStart(key) {
    loading("Preparando salida…");
    await info();
    const go = async () => {
      loading("¡Salida!");
      try {
        const r = await rpc("start_run", { p_token: getToken(), p_key: key });
        if (navigator.vibrate) navigator.vibrate([80, 60, 160]);
        viewRunning(r.started_at, r.server_now, true);
      } catch (e) {
        if (e.message.includes("unknown_runner")) { localStorage.removeItem(TOKEN_KEY); return nfcStart(key); }
        render(`<div class="error">${errMsg(e)}</div><a class="btn btn-ghost" href="./" style="margin-top:14px">Ir al inicio</a>`);
      }
    };
    if (getToken()) return go();
    render(registerForm("¡A correr!", "Primera vez aquí. Pon tu nombre y el crono arranca en cuanto pulses el botón.", "Empezar a correr ⚡"));
    bindRegister(go, { nfc: "start", k: key });
  }

  function viewRunning(startedAt, serverNow, fresh = false) {
    const offset = new Date(serverNow).getTime() - Date.now();
    const start = new Date(startedAt).getTime();
    localStorage.setItem(ACTIVE_KEY, startedAt);
    render(`
      <div class="timer-wrap">
        <span class="kicker"><span class="pulse"></span>Crono en marcha</span>
        <div class="timer" id="t">0:00.0</div>
        <p class="lead">${fresh ? "¡CORRE! 🏃" : "Sigues en carrera."} Toca la etiqueta del <b style="color:var(--sand)">final del paseo marítimo</b> para parar el tiempo.</p>
      </div>
      <div class="card">
        <ol class="steps">
          <li><div><b>Puedes bloquear el móvil</b><span class="muted">El tiempo lo guarda el servidor, no tu móvil.</span></div></li>
          <li><div><b>En meta: desbloquea y acerca el móvil</b><span class="muted">Por detrás, a la etiqueta 🏁.</span></div></li>
        </ol>
      </div>
      <button id="cancel" class="btn btn-ghost" style="margin-top:18px">Cancelar este intento</button>
    `);
    const el = document.getElementById("t");
    const loop = () => { el.textContent = fmtTime(Date.now() + offset - start); tick = requestAnimationFrame(loop); };
    loop();
    document.getElementById("cancel").onclick = async () => {
      if (!confirm("¿Cancelar el intento? No contará.")) return;
      await rpc("cancel_run", { p_token: getToken() }); localStorage.removeItem(ACTIVE_KEY); location.href = "./";
    };
  }

  // ---- NFC META ----
  async function nfcFinish(key) {
    loading("Parando el crono…");
    const i = await info();
    if (!getToken()) {
      render(`
        <span class="kicker" style="background:var(--coral)">Casi…</span>
        <h1 class="display">¿Quién eres?</h1>
        <p class="lead">Este móvil no recuerda tu salida.${DEMO ? "" : " Si empezaste con Google, entra con Google y paramos tu crono."}</p>
        <div style="margin-top:18px;display:grid;gap:12px">
          ${googleButton("Parar mi crono con Google")}
          <a class="btn btn-ghost" href="./">Volver al inicio</a>
        </div>
        <p class="muted" style="margin-top:14px;font-size:13px">Si empezaste solo con tu nombre en otro móvil o navegador, tendrás que volver a salir desde el Hotel Vela.</p>`);
      return bindGoogle({ nfc: "finish", k: key });
    }
    try {
      const r = await rpc("finish_run", { p_token: getToken(), p_key: key });
      localStorage.removeItem(ACTIVE_KEY);
      if (navigator.vibrate) navigator.vibrate([200, 80, 200, 80, 400]);
      const rows = await rpc("leaderboard", { p_month: r.month });
      const me = await rpc("get_me", { p_token: getToken() });
      viewResult(r, rows, me, i);
    } catch (e) {
      render(`
        <span class="kicker" style="background:var(--coral)">Ups</span>
        <div class="error" style="margin-top:6px">${errMsg(e)}</div>
        <a class="btn btn-primary" href="./" style="margin-top:14px">Ir al inicio</a>`);
    }
  }

  function viewResult(r, rows, me, i) {
    const pace = fmtPace(r.duration_ms, r.distance_m);
    render(`
      <div class="center">
        ${r.is_best ? `<span class="badge">${r.attempts === 1 ? "Primer tiempo 🎉" : "¡Nuevo récord personal! 🔥"}</span>` : `<span class="kicker">Intento nº ${r.attempts}</span>`}
      </div>
      <div class="card lime center">
        <div class="muted" style="font-weight:800;text-transform:uppercase;letter-spacing:.1em;font-size:13px">Tu tiempo</div>
        <div class="result-time">${fmtTime(r.duration_ms)}</div>
        <div class="stats">
          <div class="stat"><b>${pace}</b><span>min/km</span></div>
          <div class="stat"><b>${kmh(r.duration_ms, r.distance_m)}</b><span>km/h</span></div>
          <div class="stat"><b>${r.rank}º</b><span>de ${r.total}</span></div>
        </div>
        ${!r.is_best ? `<p style="margin:14px 0 0;font-weight:700">Tu mejor este mes: ${fmtTime(r.best_ms)} · ${r.attempts} intentos</p>` : ""}
      </div>
      <div class="row">
        <button id="share" class="btn btn-primary">Compartir</button>
        <a class="btn btn-ghost" href="#me">Mi historial</a>
      </div>
      ${buddiesHtml(rows, r.distance_m, me.id)}
      ${!me.strava ? `<div class="card"><b>Añade tu Strava</b><p class="muted" style="margin:6px 0 12px">Así la gente de tu ritmo te podrá seguir.</p><a class="btn btn-ghost" href="#me">Añadir Strava</a></div>` : ""}
      <div class="card"><h2>Ranking ${esc(monthLabel(r.month).toLowerCase())}</h2>${boardHtml(rows, r.distance_m, me.id, 10)}
        <a class="btn btn-ghost" href="#ranking" style="margin-top:12px">Ranking completo</a></div>
    `);
    confetti();
    document.getElementById("share").onclick = async () => {
      const text = `He hecho ${fmtTime(r.duration_ms)} (${pace}/km) en RUN DATE: Hotel Vela → final del paseo marítimo. Puesto ${r.rank}º este mes. ¿Te atreves? 🏃🌊`;
      const url = location.origin + location.pathname;
      try { if (navigator.share) await navigator.share({ title: "RUN DATE", text, url }); else { await navigator.clipboard.writeText(`${text} ${url}`); alert("¡Copiado! Pégalo donde quieras."); } } catch {}
    };
  }

  function confetti() {
    const c = document.createElement("canvas"); c.className = "confetti"; document.body.appendChild(c);
    const ctx = c.getContext("2d"); c.width = innerWidth; c.height = innerHeight;
    const cols = ["#C6FF3D", "#2DE2C5", "#FF6B4A", "#F5EFE6"];
    const ps = Array.from({ length: 140 }, () => ({ x: Math.random() * c.width, y: -20 - Math.random() * c.height * .5, vx: (Math.random() - .5) * 4, vy: 2 + Math.random() * 4, r: Math.random() * 6.28, s: 5 + Math.random() * 6, col: cols[Math.floor(Math.random() * 4)] }));
    let f = 0;
    (function draw() {
      ctx.clearRect(0, 0, c.width, c.height);
      ps.forEach((p) => { p.x += p.vx; p.y += p.vy; p.r += .1; ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(p.r); ctx.fillStyle = p.col; ctx.fillRect(-p.s / 2, -p.s / 4, p.s, p.s / 2); ctx.restore(); });
      if (++f < 220) requestAnimationFrame(draw); else c.remove();
    })();
  }

  // ------------------------------------------------------------------
  // Router
  // ------------------------------------------------------------------
  async function route() {
    try {
      if (/(^#|&)(access_token|error)=/.test(location.hash)) return await finishGoogleLogin();
      const q = new URLSearchParams(location.search);
      const nfc = q.get("nfc"), k = q.get("k");
      if (nfc) {
        // Limpiamos la URL para que recargar no vuelva a disparar la NFC
        history.replaceState(null, "", location.pathname + "#" + (nfc === "start" ? "run" : "result"));
        return nfc === "start" ? nfcStart(k) : nfcFinish(k);
      }
      const h = location.hash.slice(1).split("?")[0];
      if (h === "ranking") return viewRanking();
      if (h === "me") return viewMe();
      if (h === "run" && getToken()) {
        const me = await rpc("get_me", { p_token: getToken() });
        if (me.active) return viewRunning(me.active.started_at, me.server_now);
      }
      return viewHome();
    } catch (e) {
      render(`<div class="error">${errMsg(e)}</div><button class="btn btn-ghost" style="margin-top:14px" onclick="location.reload()">Reintentar</button>`);
    }
  }

  if (DEMO) document.getElementById("demo-banner").hidden = false;
  window.addEventListener("hashchange", route);
  route();
})();
