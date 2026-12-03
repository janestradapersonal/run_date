/* SOCIAL RACE · app.js
   Dos carreras: correr (Passeig Marítim) y bici (Tibidabo).
   La etiqueta NFC que tocas decide la carrera: ?nfc=start&k=CLAVE  /  ?nfc=finish&k=CLAVE
   Vistas: #home (defecto) · #ranking?c=mar&m=2026-12 · #me
*/
(() => {
  const CFG = window.RUNDATE_CONFIG || {};
  const DEMO = !CFG.supabaseUrl;
  const $app = document.getElementById("app");
  const TOKEN_KEY = "rundate_token";       // se mantiene el nombre para no perder cuentas existentes
  const ACTIVE_KEY = "rundate_active";
  const PENDING_KEY = "rundate_pending";
  const BASE_URL = location.origin + location.pathname;

  // ------------------------------------------------------------------
  // Backend: Supabase (RPC por HTTP) o DEMO (localStorage)
  // ------------------------------------------------------------------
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
    const COURSES = (CFG.demo && CFG.demo.courses) || [];
    const load = () => JSON.parse(localStorage.getItem("socialrace_demo_db") || "null") || seed();
    const save = (db) => localStorage.setItem("socialrace_demo_db", JSON.stringify(db));
    const month = () => new Date().toLocaleString("sv-SE", { timeZone: "Europe/Madrid" }).slice(0, 7);
    const uid = () => (crypto.randomUUID ? crypto.randomUUID() : String(Math.random()).slice(2));
    const pub = (c) => ({ id: c.id, name: c.name, sport: c.sport, distance_m: c.distance_m, start_label: c.start_label, finish_label: c.finish_label });
    function seed() {
      const m = month(); const db = { runners: [], attempts: [] };
      [["Laia", 7.9, 14], ["Marc", 8.6, 15.5], ["Nora", 9.1, 0], ["Pau", 9.4, 17], ["Júlia", 10.2, 0], ["Àlex", 10.6, 19], ["Clara", 11.3, 21]]
        .forEach(([name, run, bike], i) => {
          const id = uid();
          db.runners.push({ id, name, strava: i % 2 ? null : "https://www.strava.com/athletes/0", token: uid() });
          [["mar", run], ["tibidabo", bike]].forEach(([c, min]) => {
            if (!min) return;
            for (let j = 0; j <= i % 2; j++) db.attempts.push({ id: uid(), runner_id: id, course_id: c, month: m, started_at: new Date(Date.now() - 86400000 * (j + 1)).toISOString(), duration_ms: Math.round((min + j * .5) * 60000), status: "finished" });
          });
        });
      save(db); return db;
    }
    const me = (db, token) => { const r = db.runners.find((x) => x.token === token); if (!r) throw new Error("unknown_runner"); return r; };
    const api = {
      public_info: () => ({ month: month(), server_now: new Date().toISOString(), courses: COURSES.map(pub) }),
      register_anon: ({ p_name, p_strava }) => {
        const db = load(); const r = { id: uid(), name: p_name.trim(), strava: p_strava || null, token: uid() };
        db.runners.push(r); save(db);
        return { token: r.token, id: r.id, name: r.name, strava: r.strava, has_google: false };
      },
      update_profile: ({ p_token, p_name, p_strava }) => { const db = load(); const r = me(db, p_token); r.name = p_name.trim(); r.strava = p_strava || null; save(db); return r; },
      start_run: ({ p_token, p_key }) => {
        const db = load(); const r = me(db, p_token);
        const c = COURSES.find((x) => x.start_key === p_key); if (!c) throw new Error("bad_key");
        db.attempts.forEach((a) => { if (a.runner_id === r.id && a.status === "running") a.status = "abandoned"; });
        const a = { id: uid(), runner_id: r.id, course_id: c.id, month: month(), started_at: new Date().toISOString(), status: "running" };
        db.attempts.push(a); save(db);
        return { attempt_id: a.id, started_at: a.started_at, server_now: new Date().toISOString(), course_id: c.id };
      },
      finish_run: ({ p_token, p_key }) => {
        const db = load(); const r = me(db, p_token);
        const c = COURSES.find((x) => x.finish_key === p_key); if (!c) throw new Error("bad_key");
        const running = db.attempts.filter((x) => x.runner_id === r.id && x.status === "running");
        const a = running.filter((x) => x.course_id === c.id).sort((x, y) => y.started_at.localeCompare(x.started_at))[0];
        if (!a) throw new Error(running.length ? "wrong_course" : "no_active_run");
        const ms = Date.now() - new Date(a.started_at).getTime();
        if (ms > 7200000) { a.status = "abandoned"; save(db); throw new Error("run_expired"); }
        if (ms < c.min_pace_s_km * c.distance_m && !window.RUNDATE_DEMO_ALLOW_FAST) throw new Error("too_fast");
        Object.assign(a, { status: "finished", duration_ms: ms, finished_at: new Date().toISOString() }); save(db);
        const mine = db.attempts.filter((x) => x.runner_id === r.id && x.course_id === c.id && x.month === a.month && x.status === "finished");
        const best = Math.min(...mine.map((x) => x.duration_ms));
        const board = api.leaderboard({ p_course: c.id, p_month: a.month });
        return { course_id: c.id, sport: c.sport, duration_ms: ms, distance_m: c.distance_m, best_ms: best, is_best: ms === best, attempts: mine.length, rank: board.filter((b) => b.best_ms < best).length + 1, total: board.length, month: a.month };
      },
      cancel_run: ({ p_token }) => { const db = load(); const r = me(db, p_token); db.attempts.forEach((a) => { if (a.runner_id === r.id && a.status === "running") a.status = "abandoned"; }); save(db); },
      get_me: ({ p_token }) => {
        const db = load(); const r = me(db, p_token);
        const act = db.attempts.find((a) => a.runner_id === r.id && a.status === "running" && Date.now() - new Date(a.started_at) < 7200000);
        return { id: r.id, name: r.name, strava: r.strava, has_google: false, server_now: new Date().toISOString(),
          active: act ? { attempt_id: act.id, started_at: act.started_at, course_id: act.course_id } : null,
          attempts: db.attempts.filter((a) => a.runner_id === r.id && a.status === "finished").sort((x, y) => y.started_at.localeCompare(x.started_at)) };
      },
      leaderboard: ({ p_course = "mar", p_month } = {}) => {
        const db = load(); const m = p_month || month(); const best = {};
        db.attempts.filter((a) => a.month === m && a.status === "finished" && a.course_id === p_course).forEach((a) => {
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
    await new Promise((r) => setTimeout(r, 150));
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
  function fmtPace(ms, distM) { const p = Math.round(paceSec(ms, distM)); return `${Math.floor(p / 60)}:${String(p % 60).padStart(2, "0")}`; }
  const kmh = (ms, distM) => ((distM / 1000) / (ms / 3600000)).toFixed(1).replace(".", ",");
  const km = (m) => (m / 1000).toFixed(1).replace(".", ",");
  const monthName = (m) => { const [y, mo] = m.split("-"); return new Date(+y, +mo - 1, 1).toLocaleDateString("es-ES", { month: "long" }); };
  const monthLabel = (m) => { const [y, mo] = m.split("-"); const s = new Date(+y, +mo - 1, 1).toLocaleDateString("es-ES", { month: "long", year: "numeric" }); return s.charAt(0).toUpperCase() + s.slice(1); };
  const colorFor = (str) => ["#FF4F1A", "#2563FF", "#12B76A", "#7A5AF8", "#111111"][[...String(str)].reduce((a, c) => a + c.charCodeAt(0), 0) % 5];
  const initials = (n) => n.trim().split(/\s+/).map((w) => w[0]).slice(0, 2).join("").toUpperCase();

  // Correr → ritmo (min/km). Bici → velocidad (km/h).
  const SPORT = {
    run:  { emoji: "🏃", verb: "correr", noun: "corredores", tag: "Carrera a pie", go: "¡CORRE!" },
    bike: { emoji: "🚴", verb: "pedalear", noun: "ciclistas", tag: "Carrera en bici", go: "¡DALE CAÑA!" },
  };
  const metric = (ms, c) => c.sport === "bike" ? `${kmh(ms, c.distance_m)} km/h` : `${fmtPace(ms, c.distance_m)} /km`;
  const setAccent = (sport) => { document.documentElement.dataset.sport = sport || "run"; };

  function normalizeStrava(v) {
    v = (v || "").trim();
    if (!v) return "";
    if (/^\d+$/.test(v)) return `https://www.strava.com/athletes/${v}`;
    const app = v.match(/strava\.app\.link\/[A-Za-z0-9_-]+/i);       // "Compartir perfil" de la app
    if (app) return `https://${app[0]}`;
    const m = v.match(/strava\.com\/(athletes\/\d+|[a-z0-9_-]+(\/[a-z0-9_-]+)?)/i);
    if (m) return `https://www.${m[0]}`;
    return null; // inválido
  }

  const ERRORS = {
    unknown_runner: "No te encontramos en este móvil. Vuelve a entrar.",
    google_cancelled: "No se pudo entrar con Google. Prueba otra vez o entra solo con tu nombre.",
    not_authenticated: "La sesión de Google ha caducado. Vuelve a pulsar «Continuar con Google».",
    bad_key: "Este enlace NFC no es válido. Acerca el móvil a una etiqueta oficial de Social Race.",
    no_active_run: "No tienes ninguna salida activa. Empieza tocando la etiqueta de SALIDA.",
    wrong_course: "Tienes en marcha la otra carrera. Esta meta no es la suya: ve a su meta o vuelve a salir aquí.",
    run_expired: "Tu salida caducó (más de 2 horas). Vuelve a empezar desde la salida.",
    too_fast: "Demasiado rápido para ser verdad 😅 Ese tiempo no cuenta.",
    network: "Sin conexión. Revisa los datos móviles y vuelve a tocar la etiqueta.",
  };
  const errMsg = (e) => ERRORS[e.message] || ERRORS[Object.keys(ERRORS).find((k) => String(e.message).includes(k))] || `Algo ha fallado: ${e.message}`;

  let INFO = null;
  async function info() { if (!INFO) INFO = await rpc("public_info"); return INFO; }
  const courseById = (i, id) => i.courses.find((c) => c.id === id) || i.courses[0];

  let tick = null;
  const stopTick = () => { if (tick) cancelAnimationFrame(tick); tick = null; };
  const render = (html) => { stopTick(); $app.innerHTML = html; window.scrollTo(0, 0); };
  const loading = (txt = "Cargando…") => render(`<div class="timer-wrap muted">${txt}</div>`);

  // ------------------------------------------------------------------
  // Bloques reutilizables
  // ------------------------------------------------------------------
  function boardHtml(rows, c, meId, limit = 50) {
    if (!rows.length) return `<p class="empty">Nadie ha hecho esta carrera todavía este mes.<br><b>El primer puesto está libre.</b> 🥇</p>`;
    return `<ol class="board">${rows.slice(0, limit).map((r, i) => `
      <li class="${r.id === meId ? "me" : ""}">
        <span class="pos">${i + 1}</span>
        <div>
          <div class="name">${esc(r.name)}${r.strava ? ` <a class="strava-link" href="${esc(r.strava)}" target="_blank" rel="noopener">Strava</a>` : ""}</div>
          <div class="sub">${r.attempts} ${r.attempts === 1 ? "intento" : "intentos"}</div>
        </div>
        <div class="time">${fmtTime(r.best_ms)}<small>${metric(r.best_ms, c)}</small></div>
      </li>`).join("")}</ol>`;
  }

  // Gente de tu nivel: ±8 % de tu mejor tiempo en esa carrera
  function buddiesHtml(rows, c, meId) {
    const mine = rows.find((r) => r.id === meId);
    if (!mine) return "";
    const list = rows.filter((r) => r.id !== meId)
      .map((r) => ({ ...r, diff: (r.best_ms - mine.best_ms) / 1000 }))
      .filter((r) => Math.abs(r.diff) <= mine.best_ms / 1000 * 0.08)
      .sort((a, b) => Math.abs(a.diff) - Math.abs(b.diff)).slice(0, 5);
    return `
      <div class="card">
        <h2>Gente de tu nivel 🤝</h2>
        <p class="muted" style="margin:-4px 0 14px">${SPORT[c.sport].noun.charAt(0).toUpperCase() + SPORT[c.sport].noun.slice(1)} que van como tú. Síguelos en Strava y quedad para entrenar juntos.</p>
        ${list.length ? `<div class="buddies">${list.map((r) => `
          <div class="buddy">
            <div class="avatar" style="background:${colorFor(r.name)}">${esc(initials(r.name))}</div>
            <div class="info"><b>${esc(r.name)}</b>
              <span class="muted small">${fmtTime(r.best_ms, false)} · ${Math.abs(r.diff) < 1 ? "mismo tiempo" : `${Math.round(Math.abs(r.diff))} s ${r.diff < 0 ? "más rápido" : "más lento"}`}</span></div>
            ${r.strava ? `<a class="btn btn-strava" href="${esc(r.strava)}" target="_blank" rel="noopener">Seguir</a>` : `<span class="muted small">sin Strava</span>`}
          </div>`).join("")}</div>` : `<p class="empty">Aún no hay nadie a tu nivel. Comparte la carrera y trae a tu gente 💪</p>`}
      </div>`;
  }

  const stravaNudge = () => `
    <div class="card soft">
      <b>🔗 Añade tu Strava</b>
      <p class="muted" style="margin:6px 0 12px">Es lo que hace que la gente de tu nivel te encuentre y te siga.</p>
      <a class="btn btn-dark" href="#me">Añadir mi Strava</a>
    </div>`;

  const GOOGLE_SVG = `<svg width="20" height="20" viewBox="0 0 48 48" aria-hidden="true"><path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.4-.4-3.5z"/><path fill="#FF3D00" d="M6.3 14.7l6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z"/><path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-7.9l-6.5 5C9.5 39.6 16.2 44 24 44z"/><path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.4-.4-3.5z"/></svg>`;
  const googleButton = (label = "Continuar con Google") =>
    DEMO ? "" : `<button type="button" class="btn btn-google" data-google>${GOOGLE_SVG}<span>${label}</span></button>`;

  async function goGoogle(pending) {
    const base = CFG.supabaseUrl.replace(/\/$/, "");
    try {
      const s = await fetch(`${base}/auth/v1/settings`, { headers: { apikey: CFG.supabaseAnonKey } }).then((r) => r.json());
      if (!s.external || !s.external.google) { alert("El acceso con Google aún no está disponible. De momento entra solo con tu nombre 🙂"); return; }
    } catch { /* sin conexión: lo intentamos igualmente */ }
    localStorage.setItem(PENDING_KEY, JSON.stringify(pending || {}));
    location.href = `${base}/auth/v1/authorize?provider=google&redirect_to=${encodeURIComponent(BASE_URL)}`;
  }

  function registerForm(title, sub, cta) {
    return `
      <span class="kicker dark">${DEMO ? "Demo" : "Primera vez"}</span>
      <h1 class="display">${title}</h1>
      <p class="lead">${sub}</p>
      <form id="reg" autocomplete="on">
        <label>Tu nombre<input name="name" required minlength="2" maxlength="40" autocomplete="given-name" placeholder="Ej: Laia"></label>
        <div class="strava-box">
          <label><span>Tu Strava <span class="hint">(muy recomendado)</span></span><input name="strava" autocomplete="off" placeholder="Pega aquí tu enlace de Strava"></label>
          <p class="hint" style="margin:8px 0 0">Así la gente de tu nivel te encuentra. En la app de Strava: tu perfil → <b>Compartir</b> → <b>Copiar enlace</b>.</p>
        </div>
        <div id="err"></div>
        <button class="btn btn-primary" type="submit">${cta}</button>
        ${DEMO ? "" : `<div class="or"><span>o</span></div>
        ${googleButton()}
        <p class="hint center" style="margin:0">Con Google no pierdes tu historial si cambias de móvil.</p>`}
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
    setAccent("run");
    loading();
    const i = await info();
    const boards = await Promise.all(i.courses.map((c) => rpc("leaderboard", { p_course: c.id })));
    let me = null;
    if (getToken()) { try { me = await rpc("get_me", { p_token: getToken() }); } catch { /* token viejo */ } }
    if (me && me.active) return viewRunning(me.active.started_at, me.server_now, me.active.course_id);
    const mineBest = (cid) => { const a = me ? me.attempts.filter((x) => x.course_id === cid && x.month === i.month) : []; return a.length ? Math.min(...a.map((x) => x.duration_ms)) : null; };
    render(`
      <span class="kicker">Gratis · Abierta a todos</span>
      <h1 class="display">¿Cuánto<br><em>vales?</em></h1>
      <p class="lead">Toca la etiqueta de salida con el móvil, da todo y toca la de meta. Ranking cada mes y <b style="color:var(--ink)">gente de tu nivel</b> para entrenar.</p>

      <div class="races">
        ${i.courses.map((c, n) => {
          const rows = boards[n]; const leader = rows[0]; const mb = mineBest(c.id);
          return `
          <a class="race ${c.sport}" href="#ranking?c=${c.id}">
            <span class="emoji">${SPORT[c.sport].emoji}</span>
            <div class="tag">${SPORT[c.sport].tag}</div>
            <h3>${esc(c.name)}</h3>
            <div class="route">${esc(c.start_label)} → ${esc(c.finish_label)}</div>
            <div class="facts">
              <span class="fact">${km(c.distance_m)} km</span>
              <span class="fact">${rows.length} ${rows.length === 1 ? "participante" : "participantes"}</span>
              <span class="fact">🥇 ${leader ? `${fmtTime(leader.best_ms, false)}` : "libre"}</span>
              ${mb ? `<span class="fact">Tú: ${fmtTime(mb, false)}</span>` : ""}
            </div>
          </a>`;
        }).join("")}
      </div>

      <div class="card">
        <h2>Así de fácil</h2>
        <ol class="steps">
          <li><div><b>Toca la etiqueta de SALIDA</b><span class="muted">Acerca el móvil. La primera vez: tu nombre y tu Strava.</span></div></li>
          <li><div><b>Da todo</b><span class="muted">El crono va en el servidor: puedes bloquear el móvil.</span></div></li>
          <li><div><b>Toca la etiqueta de META</b><span class="muted">Tu tiempo, tu puesto y gente de tu nivel.</span></div></li>
        </ol>
      </div>

      ${me && !me.strava ? stravaNudge() : ""}

      <div class="card ink">
        <h2>¿Entrenas solo?</h2>
        <p class="muted" style="margin:0">Si no tienes con quién salir, o tu gente va a otro ritmo, aquí encuentras a quien va como tú. Mira su tiempo, síguele en Strava y quedad.</p>
      </div>
      <p class="muted center small" style="margin-top:20px">Intentos ilimitados · Cuenta tu mejor tiempo · Cada mes, ranking nuevo</p>
    `);
  }

  async function viewRanking() {
    loading();
    const i = await info();
    const params = new URLSearchParams(location.hash.split("?")[1] || "");
    const c = courseById(i, params.get("c") || "mar");
    setAccent(c.sport);
    const month = params.get("m") || i.month;
    const rows = await rpc("leaderboard", { p_course: c.id, p_month: month });
    let meId = null;
    if (getToken()) { try { meId = (await rpc("get_me", { p_token: getToken() })).id; } catch {} }
    const [y, m] = month.split("-").map(Number);
    const key = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
    const prev = key(new Date(y, m - 2, 1)), next = key(new Date(y, m, 1));
    render(`
      <span class="kicker">${SPORT[c.sport].emoji} Ranking · ${esc(monthLabel(month))}</span>
      <h1 class="display">${esc(c.name)}</h1>
      <p class="lead">${esc(c.start_label)} → ${esc(c.finish_label)} · ${km(c.distance_m)} km</p>
      <div class="seg">${i.courses.map((x) => `<a class="${x.id === c.id ? "on" : ""}" href="#ranking?c=${x.id}&m=${month}">${SPORT[x.sport].emoji} ${esc(x.name)}</a>`).join("")}</div>
      <div class="card">${boardHtml(rows, c, meId, 500)}</div>
      <div class="row">
        <a class="btn btn-ghost" href="#ranking?c=${c.id}&m=${prev}">← ${esc(monthName(prev))}</a>
        ${month < i.month ? `<a class="btn btn-ghost" href="#ranking?c=${c.id}&m=${next}">${esc(monthName(next))} →</a>` : ""}
      </div>
      ${meId ? buddiesHtml(rows, c, meId) : ""}
    `);
  }

  async function viewMe() {
    setAccent("run");
    loading();
    const i = await info();
    if (!getToken()) {
      render(registerForm("Únete", "Crea tu perfil. Luego solo tienes que tocar una etiqueta de salida.", "Crear perfil"));
      return bindRegister(() => viewMe(), { view: "me" });
    }
    let me;
    try { me = await rpc("get_me", { p_token: getToken() }); }
    catch (e) { localStorage.removeItem(TOKEN_KEY); return viewMe(); }
    const perCourse = i.courses.map((c) => {
      const all = me.attempts.filter((a) => (a.course_id || "mar") === c.id);
      const month = all.filter((a) => a.month === i.month);
      const best = month.length ? Math.min(...month.map((a) => a.duration_ms)) : null;
      const pr = all.length ? Math.min(...all.map((a) => a.duration_ms)) : null;
      return { c, all, month, best, pr };
    });
    const ac = me.active ? courseById(i, me.active.course_id) : null;
    render(`
      <span class="kicker dark">Mi perfil</span>
      <h1 class="display">${esc(me.name)}</h1>
      ${ac ? `<div class="card acc"><b>${SPORT[ac.sport].emoji} Tienes una carrera en marcha: ${esc(ac.name)}</b><div class="row"><a class="btn btn-ghost" href="#run">Ver crono</a></div></div>` : ""}
      ${!me.strava ? stravaNudgeInline() : ""}
      ${perCourse.map(({ c, all, month, best, pr }) => `
        <div class="card">
          <h2>${SPORT[c.sport].emoji} ${esc(c.name)}</h2>
          <div class="stats">
            <div class="stat"><b>${fmtTime(best, false)}</b><span>Mejor del mes</span></div>
            <div class="stat"><b>${month.length}</b><span>Intentos mes</span></div>
            <div class="stat"><b>${best ? (c.sport === "bike" ? kmh(best, c.distance_m) : fmtPace(best, c.distance_m)) : "—"}</b><span>${c.sport === "bike" ? "km/h" : "min/km"}</span></div>
          </div>
          ${all.length ? `
            <p class="muted center small" style="margin:12px 0 6px">Récord personal: <b style="color:var(--ink)">${fmtTime(pr)}</b> · ${all.length} en total</p>
            <ul class="history">${all.slice(0, 15).map((a) => { const isBest = a.duration_ms === best && a.month === i.month; return `
              <li class="${isBest ? "best" : ""}">
                <span>${new Date(a.started_at).toLocaleString("es-ES", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}</span>
                <span>${fmtTime(a.duration_ms)} · ${metric(a.duration_ms, c)}${isBest ? " ⭐" : ""}</span>
              </li>`; }).join("")}</ul>`
            : `<p class="empty" style="padding-bottom:0">Aún no la has hecho. Ve a «${esc(c.start_label)}» y toca la etiqueta ${SPORT[c.sport].emoji}</p>`}
        </div>`).join("")}
      ${!DEMO && !me.has_google ? `<div class="card"><b>No pierdas tu historial</b><p class="muted" style="margin:6px 0 12px">Ahora tu cuenta solo vive en este móvil. Guárdala con Google.</p>${googleButton("Guardar con Google")}</div>` : ""}
      ${!DEMO && me.has_google ? `<p class="muted small" style="margin-top:12px">✓ Cuenta guardada con Google</p>` : ""}
      <div class="card" id="edit-card">
        <h2>Editar perfil</h2>
        <form id="edit" style="margin-top:0">
          <label>Nombre<input name="name" required minlength="2" maxlength="40" value="${esc(me.name)}"></label>
          <div class="strava-box">
            <label>Tu Strava<input name="strava" value="${esc(me.strava || "")}" placeholder="Pega aquí tu enlace de Strava"></label>
            <p class="hint" style="margin:8px 0 0">App de Strava: tu perfil → <b>Compartir</b> → <b>Copiar enlace</b>.</p>
          </div>
          <div id="err"></div>
          <button class="btn btn-dark" type="submit">Guardar</button>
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
    const jump = document.getElementById("to-edit");
    if (jump) jump.onclick = () => { document.getElementById("edit-card").scrollIntoView({ behavior: "smooth" }); document.querySelector("#edit input[name=strava]").focus({ preventScroll: true }); };
    bindGoogle({ view: "me" });
    document.getElementById("logout").onclick = () => {
      const msg = me.has_google ? "¿Cerrar sesión? Podrás volver a entrar con Google." : "Tu cuenta no está guardada con Google: si cierras sesión perderás tu historial en este móvil. ¿Seguro?";
      if (confirm(msg)) { localStorage.removeItem(TOKEN_KEY); viewMe(); }
    };
  }
  const stravaNudgeInline = () => `
    <div class="card soft">
      <b>🔗 Añade tu Strava</b>
      <p class="muted" style="margin:6px 0 12px">Es lo que hace que la gente de tu nivel te encuentre.</p>
      <button class="btn btn-dark" id="to-edit" type="button">Añadir ahora</button>
    </div>`;

  // ---- NFC SALIDA (la clave decide la carrera) ----
  async function nfcStart(key) {
    loading("Preparando salida…");
    await info();
    const go = async () => {
      loading("¡Salida!");
      try {
        const r = await rpc("start_run", { p_token: getToken(), p_key: key });
        if (navigator.vibrate) navigator.vibrate([80, 60, 160]);
        viewRunning(r.started_at, r.server_now, r.course_id, true);
      } catch (e) {
        if (e.message.includes("unknown_runner")) { localStorage.removeItem(TOKEN_KEY); return nfcStart(key); }
        render(`<div class="error">${errMsg(e)}</div><a class="btn btn-ghost" href="./" style="margin-top:14px">Ir al inicio</a>`);
      }
    };
    if (getToken()) return go();
    render(registerForm("¡A por ello!", "Pon tu nombre y tu Strava. El crono arranca en cuanto pulses el botón.", "Empezar ⚡"));
    bindRegister(go, { nfc: "start", k: key });
  }

  async function viewRunning(startedAt, serverNow, courseId, fresh = false) {
    const i = await info();
    const c = courseById(i, courseId);
    setAccent(c.sport);
    const offset = new Date(serverNow).getTime() - Date.now();
    const start = new Date(startedAt).getTime();
    localStorage.setItem(ACTIVE_KEY, startedAt);
    render(`
      <div class="timer-wrap">
        <span class="kicker"><span class="pulse"></span>${SPORT[c.sport].emoji} ${esc(c.name)} · en marcha</span>
        <div class="timer" id="t">0:00.0</div>
        <p class="lead"><b style="color:var(--ink);font-size:22px">${fresh ? SPORT[c.sport].go : "Sigues en carrera."}</b><br>Para el crono tocando la etiqueta de <b style="color:var(--ink)">${esc(c.finish_label)}</b>.</p>
      </div>
      <div class="card">
        <ol class="steps">
          <li><div><b>Bloquea el móvil si quieres</b><span class="muted">El tiempo lo guarda el servidor.</span></div></li>
          <li><div><b>En meta: desbloquea y acerca el móvil</b><span class="muted">Por detrás, a la etiqueta 🏁</span></div></li>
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
        <span class="kicker dark">Casi…</span>
        <h1 class="display">¿Quién eres?</h1>
        <p class="lead">Este móvil no recuerda tu salida.${DEMO ? "" : " Si empezaste con Google, entra con Google y paramos tu crono."}</p>
        <div style="margin-top:18px;display:grid;gap:12px">
          ${googleButton("Parar mi crono con Google")}
          <a class="btn btn-ghost" href="./">Volver al inicio</a>
        </div>
        <p class="muted small" style="margin-top:14px">Si empezaste solo con tu nombre en otro móvil o navegador, tendrás que volver a salir.</p>`);
      return bindGoogle({ nfc: "finish", k: key });
    }
    try {
      const r = await rpc("finish_run", { p_token: getToken(), p_key: key });
      localStorage.removeItem(ACTIVE_KEY);
      if (navigator.vibrate) navigator.vibrate([200, 80, 200, 80, 400]);
      const c = courseById(i, r.course_id);
      const [rows, me] = await Promise.all([rpc("leaderboard", { p_course: c.id, p_month: r.month }), rpc("get_me", { p_token: getToken() })]);
      viewResult(r, rows, me, c);
    } catch (e) {
      render(`
        <span class="kicker dark">Ups</span>
        <div class="error" style="margin-top:6px">${errMsg(e)}</div>
        <a class="btn btn-dark" href="./" style="margin-top:14px">Ir al inicio</a>`);
    }
  }

  function viewResult(r, rows, me, c) {
    setAccent(c.sport);
    const bike = c.sport === "bike";
    const headline = r.rank === 1 ? "¡Eres el nº 1! 👑" : r.is_best ? (r.attempts === 1 ? "¡Primer tiempo! 🎉" : "¡Nuevo récord personal! 🔥") : `Intento nº ${r.attempts}`;
    render(`
      <div class="center"><span class="badge">${headline}</span></div>
      <div class="card acc center">
        <div style="font-weight:800;text-transform:uppercase;letter-spacing:.1em;font-size:13px">${SPORT[c.sport].emoji} ${esc(c.name)}</div>
        <div class="result-time">${fmtTime(r.duration_ms)}</div>
        <div class="stats">
          <div class="stat"><b>${bike ? kmh(r.duration_ms, r.distance_m) : fmtPace(r.duration_ms, r.distance_m)}</b><span>${bike ? "km/h" : "min/km"}</span></div>
          <div class="stat"><b>${bike ? fmtPace(r.duration_ms, r.distance_m) : kmh(r.duration_ms, r.distance_m)}</b><span>${bike ? "min/km" : "km/h"}</span></div>
          <div class="stat"><b>${r.rank}º</b><span>de ${r.total}</span></div>
        </div>
        ${!r.is_best ? `<p style="margin:14px 0 0;font-weight:700">Tu mejor este mes: ${fmtTime(r.best_ms)} · ${r.attempts} intentos</p>` : ""}
      </div>
      <div class="row">
        <button id="share" class="btn btn-dark">Retar a alguien</button>
        <a class="btn btn-ghost" href="#me">Mi historial</a>
      </div>
      ${!me.strava ? stravaNudge() : ""}
      ${buddiesHtml(rows, c, me.id)}
      <div class="card"><h2>Ranking de ${esc(monthName(r.month))}</h2>${boardHtml(rows, c, me.id, 10)}
        <a class="btn btn-ghost" href="#ranking?c=${c.id}" style="margin-top:12px">Ranking completo</a></div>
    `);
    confetti(c.sport);
    document.getElementById("share").onclick = async () => {
      const text = `He hecho ${fmtTime(r.duration_ms)} en ${c.name} (${metric(r.duration_ms, c)}) en SOCIAL RACE. Puesto ${r.rank}º este mes. ¿Me ganas? ${SPORT[c.sport].emoji}`;
      try { if (navigator.share) await navigator.share({ title: "SOCIAL RACE", text, url: BASE_URL }); else { await navigator.clipboard.writeText(`${text} ${BASE_URL}`); alert("¡Copiado! Pégalo donde quieras."); } } catch {}
    };
  }

  function confetti(sport) {
    const c = document.createElement("canvas"); c.className = "confetti"; document.body.appendChild(c);
    const ctx = c.getContext("2d"); c.width = innerWidth; c.height = innerHeight;
    const cols = sport === "bike" ? ["#2563FF", "#111111", "#7FA3FF", "#FFD23F"] : ["#FF4F1A", "#111111", "#FFB199", "#FFD23F"];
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
        history.replaceState(null, "", location.pathname + "#" + (nfc === "start" ? "run" : "result"));
        return nfc === "start" ? nfcStart(k) : nfcFinish(k);
      }
      const h = location.hash.slice(1).split("?")[0];
      if (h === "ranking") return await viewRanking();
      if (h === "me") return await viewMe();
      if (h === "run" && getToken()) {
        const me = await rpc("get_me", { p_token: getToken() });
        if (me.active) return viewRunning(me.active.started_at, me.server_now, me.active.course_id);
      }
      return await viewHome();
    } catch (e) {
      render(`<div class="error">${errMsg(e)}</div><button class="btn btn-ghost" style="margin-top:14px" onclick="location.reload()">Reintentar</button>`);
    }
  }

  if (DEMO) document.getElementById("demo-banner").hidden = false;
  window.addEventListener("hashchange", route);
  route();
})();
