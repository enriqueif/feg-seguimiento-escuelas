/* Seguimiento de Escuelas de Golf FEG — app estática sobre Supabase */
{
const CFG = window.FEG_CONFIG || {};
const $ = id => document.getElementById(id);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const n = v => Math.max(0, Math.floor(Number(v) || 0));

// ---------- Reglas del programa ----------
const REQ = [['carta','Carta Compromiso firmada (antes del 15/03)'],['referente','Referente institucional designado'],['padron','Padrón inicial cargado (antes del 31/03)'],['programa','Programa anual de actividades presentado'],['registro','Inscripción vigente en el Registro de Escuelas FEG'],['rendicion2026','Rendición del año anterior aprobada o plan de regularización']];
const MESES = ['Ene','Feb','Mar','Abr','May','Jun','Jul','Ago','Sep','Oct','Nov','Dic'];
const TRAMOS = ['T1 base','T2','T3','T4'];
const FACT = {A:1, B:.7, C:.4};
const LV = {A:'A', B:'B', C:'C', X:'No hab.'};
const ROLES = [['pendiente','Pendiente'],['consulta','Consulta'],['referente','Referente'],['admin','Admin']];
// Campos que carga el referente de la escuela; el resto lo valida la FEG (admin).
// Meses de seguimiento: marzo (índice 2) a diciembre (índice 11). El arreglo guarda los 12 meses.
const MESES_SEG = [2,3,4,5,6,7,8,9,10,11];
const CAMPOS_REFERENTE = new Set(['alumnos','nuevos','meses','torneos','captacion','tests','referente_nombre','profesor','notas']);
const tier = (v, steps) => { for (const [min, p] of steps) if (v >= min) return p; return 0; };

function norm(d) {
  d = d || {};
  const arr = (a, len, f) => Array.from({length: len}, (_, i) => f(Array.isArray(a) ? a[i] : undefined));
  return {
    id: String(d.id || ''), nombre: String(d.nombre || 'Escuela sin nombre'), corto: String(d.corto || ''), orden: Number(d.orden) || 99,
    base2026_padron: n(d.base2026_padron), base2026_estado: String(d.base2026_estado || ''),
    req: Object.fromEntries(REQ.map(([k]) => [k, !!(d.req && d.req[k])])),
    alumnos: n(d.alumnos), nuevos: n(d.nuevos), meses: arr(d.meses, 12, v => !!v),
    torneos: n(d.torneos), fechas: n(d.fechas), captacion: n(d.captacion), capacit: n(d.capacit),
    reglas: !!d.reglas, tests: Math.min(2, n(d.tests)), rend: arr(d.rend, 4, v => !!v),
    tramos: arr(d.tramos, 4, v => ['pendiente','pagado','retenido'].includes(v) ? v : 'pendiente'),
    referente_nombre: String(d.referente_nombre || ''), profesor: String(d.profesor || ''), notas: String(d.notas || ''),
    alumnos_verificados: d.alumnos_verificados === null || d.alumnos_verificados === undefined || d.alumnos_verificados === '' ? null : n(d.alumnos_verificados),
    visita_fecha: d.visita_fecha || null,
    actualizado_en: d.actualizado_en || null
  };
}
// Para el puntaje vale el número verificado en la visita del coach; si todavía no hubo visita, el declarado.
const alumnosEf = s => s.alumnos_verificados === null ? s.alumnos : s.alumnos_verificados;
function parts(s) { return [
  ['Alumnos activos', tier(alumnosEf(s), [[20,10],[12,7],[6,4]]), 10],
  ['Alumnos nuevos', tier(s.nuevos, [[8,10],[4,6],[1,3]]), 10],
  ['Asistencia cargada', MESES_SEG.filter(i => s.meses[i]).length, 10],
  ['Torneos internos', tier(s.torneos, [[4,10],[2,5],[1,2]]), 10],
  ['Fechas Circuito Junior', tier(s.fechas, [[4,15],[3,10],[2,6],[1,3]]), 15],
  ['Acciones de captación', tier(s.captacion, [[3,10],[2,7],[1,4]]), 10],
  ['Capacitación profesor', tier(s.capacit, [[3,10],[2,7],[1,4]]), 10],
  ['Curso de reglas', s.reglas ? 5 : 0, 5],
  ['Test de habilidades', s.tests * 5, 10],
  ['Rendiciones en término', s.rend.filter(Boolean).length * 2.5, 10]]; }
function calc(s) {
  const p = parts(s), score = p.reduce((a, x) => a + x[1], 0), reqOk = REQ.filter(([k]) => s.req[k]).length, hab = reqOk === 6;
  const lvl = !hab ? 'X' : score >= 75 ? 'A' : score >= 50 ? 'B' : 'C';
  return {p, score, reqOk, hab, lvl, aporte: hab ? 40 + 60 * FACT[lvl] : 0};
}
const lvColor = l => l === 'A' ? 'var(--a)' : l === 'B' ? 'var(--b)' : l === 'C' ? 'var(--c)' : 'var(--off)';

// ---------- Estado ----------
let sb = null, sesion = null, perfil = null, escuelas = [], perfiles = [], historial = [], sel = null, canal = null;
const pendientes = {}, timers = {}, guardando = {};
const esAdmin = () => perfil && perfil.activo && perfil.rol === 'admin';
const puedeEditar = (e, campo) => esAdmin() || (perfil && perfil.activo && perfil.rol === 'referente' && e.id === perfil.escuela_id && CAMPOS_REFERENTE.has(campo));

function msg(t, err) { const m = $('msg'); m.textContent = t || ''; m.style.display = t ? 'block' : 'none'; m.classList.toggle('err', !!err); }
function mostrar(vista) { for (const v of ['vista-login','vista-nueva-clave','vista-pendiente','vista-app']) $(v).hidden = v !== vista; }
function setSave(t) { const s = $('save'); if (s) s.textContent = t; }

// ---------- Arranque ----------
$('temporada').textContent = CFG.TEMPORADA || '';
if (!window.supabase || !CFG.SUPABASE_URL || CFG.SUPABASE_URL.includes('TU-PROYECTO')) {
  msg('Falta configurar la conexión: completá SUPABASE_URL y SUPABASE_ANON_KEY en config.js (ver README).', true);
} else {
  sb = window.supabase.createClient(CFG.SUPABASE_URL, CFG.SUPABASE_ANON_KEY);
  sb.auth.onAuthStateChange((evento, s) => {
    setTimeout(() => {
      if (evento === 'PASSWORD_RECOVERY') { sesion = s; mostrar('vista-nueva-clave'); return; }
      if (evento === 'SIGNED_OUT') { salirLimpio(); return; }
      if (evento === 'SIGNED_IN' || evento === 'INITIAL_SESSION') {
        if (s && (!sesion || sesion.user.id !== s.user.id)) { sesion = s; iniciar(); }
        else if (!s) { sesion = null; mostrar('vista-login'); }
      }
    }, 0);
  });
}

function salirLimpio() {
  sesion = null; perfil = null; escuelas = []; perfiles = []; historial = []; sel = null;
  if (canal) { sb.removeChannel(canal); canal = null; }
  $('cuenta').hidden = true; $('kpis').hidden = true; mostrar('vista-login');
}

async function iniciar() {
  msg('');
  const {data, error} = await sb.from('perfiles').select('*').eq('id', sesion.user.id).maybeSingle();
  if (error) { msg('No se pudo leer tu perfil: ' + error.message, true); return; }
  perfil = data;
  $('cuenta').hidden = false;
  $('quien').textContent = (perfil && (perfil.nombre || perfil.email)) || sesion.user.email;
  if (!perfil || !perfil.activo || perfil.rol === 'pendiente') { mostrar('vista-pendiente'); if (perfil && !perfil.activo) $('vista-pendiente').querySelector('p').textContent = 'Tu usuario está desactivado. Consultá con un administrador de la FEG.'; return; }
  document.body.classList.toggle('es-admin', esAdmin());
  for (const el of document.querySelectorAll('.solo-admin')) el.hidden = !esAdmin();
  mostrar('vista-app'); $('kpis').hidden = false;
  await cargarEscuelas();
  if (!canal) {
    canal = sb.channel('escuelas-cambios')
      .on('postgres_changes', {event: '*', schema: 'public', table: 'escuelas'}, cambioRemoto)
      .subscribe();
  }
  if (esAdmin()) cargarPerfiles();
  ruta();
}

async function cargarEscuelas() {
  const {data, error} = await sb.from('escuelas').select('*').order('orden');
  if (error) { msg('No se pudieron leer las escuelas: ' + error.message, true); return; }
  escuelas = data.map(norm);
  render();
}

function cambioRemoto(p) {
  const id = (p.new && p.new.id) || (p.old && p.old.id);
  if (!id || timers[id] || guardando[id]) return;
  if (p.eventType === 'DELETE') escuelas = escuelas.filter(e => e.id !== id);
  else { const nueva = norm(p.new), i = escuelas.findIndex(e => e.id === id); if (i >= 0) escuelas[i] = nueva; else escuelas.push(nueva); }
  const a = document.activeElement, escribiendo = a && a.dataset && a.dataset.txt && $('ficha').contains(a);
  if (escribiendo) { kpis(); tabla(); } else render();
}

// ---------- Rutas (pestañas) ----------
const TABS = ['tablero','usuarios','historial','descargas','cuenta'];
function ruta() {
  let t = location.hash.replace('#', '');
  if (!TABS.includes(t) || ((t === 'usuarios' || t === 'historial') && !esAdmin())) t = 'tablero';
  for (const x of TABS) $('tab-' + x).hidden = x !== t;
  for (const a of document.querySelectorAll('#tabs a')) a.classList.toggle('on', a.dataset.tab === t);
  if (t === 'usuarios') cargarPerfiles();
  if (t === 'historial') cargarHistorial();
  if (t === 'cuenta') cuenta();
}
window.addEventListener('hashchange', () => { if (perfil && !$('vista-app').hidden) ruta(); });

// ---------- Tablero ----------
function kpis() {
  const c = escuelas.map(e => ({e, c: calc(e)}));
  const A = c.filter(x => x.c.lvl === 'A').length, al = c.reduce((a, x) => a + alumnosEf(x.e), 0), nu = c.reduce((a, x) => a + x.e.nuevos, 0);
  const pag = c.reduce((a, x) => a + x.e.tramos.filter(t => t === 'pagado').length, 0), tot = escuelas.length * 4;
  const k = [[A, 6, 'escuelas en Nivel A · meta 6'], [al, 200, 'alumnos activos · meta 200'], [nu, 50, 'alumnos nuevos · meta 50'], [pag, tot, 'tramos pagados de ' + tot]];
  $('kpis').innerHTML = k.map(([v, m, l]) => `<div class="kv"><b>${v}<small> / ${m}</small></b><span>${esc(l)}</span><div class="meter"><i style="width:${m ? Math.min(100, v / m * 100) : 0}%"></i></div></div>`).join('');
}
function tabla() {
  const f = $('filtro').value;
  const list = escuelas.map(e => ({e, c: calc(e)})).filter(x => !f || x.c.lvl === f).sort((a, b) => b.c.score - a.c.score || a.e.orden - b.e.orden);
  if (!escuelas.length) { $('tb').innerHTML = '<tr><td colspan="8" class="note">Todavía no hay escuelas cargadas.</td></tr>'; return; }
  if (!list.length) { $('tb').innerHTML = '<tr><td colspan="8" class="note">Ninguna escuela en ese nivel.</td></tr>'; return; }
  $('tb').innerHTML = list.map(({e, c}) => `<tr tabindex="0" data-id="${esc(e.id)}" class="${e.id === sel ? 'sel' : ''}">
    <td class="club">${esc(e.corto || e.nombre)}<small>${esc(e.corto ? e.nombre : '')}</small></td>
    <td class="r"><span class="req ${c.hab ? 'ok' : 'no'}">${c.reqOk}/6</span></td>
    <td class="r num" style="font-size:18px" title="${e.alumnos_verificados === null ? 'Declarados, sin visita todavía' : 'Verificados en la visita (declarados: ' + e.alumnos + ')'}">${alumnosEf(e)}${e.alumnos_verificados === null ? '' : ' ✓'}</td>
    <td><div class="score"><div class="track"><i style="width:${c.score}%;background:${lvColor(c.lvl)}"></i></div><b class="num">${c.score}</b></div></td>
    <td><span class="lvl ${c.lvl}">${LV[c.lvl]}</span></td>
    <td class="hide-s"><div class="chips">${e.tramos.map((t, i) => `<span class="chip ${t}" title="Tramo ${i + 1}: ${t}">${i + 1}</span>`).join('')}</div></td>
    <td class="r num hide-s" style="font-size:18px">${Math.round(c.aporte)}%</td>
    <td class="r hide-s">${e.base2026_padron || '—'}<small class="note" style="display:block">${esc(e.base2026_estado)}</small></td></tr>`).join('');
}
function stepper(e, key, label, pts, max) {
  const dis = puedeEditar(e, key) ? '' : 'disabled';
  return `<div class="row"><span>${esc(label)}</span><span class="step"><button data-dec="${key}" aria-label="Restar" ${dis}>−</button><input inputmode="numeric" data-num="${key}" value="${e[key]}" aria-label="${esc(label)}" ${dis}><button data-inc="${key}" aria-label="Sumar" ${dis}>+</button></span><span class="pts">${pts}/${max}</span></div>`;
}
function ficha() {
  const el = $('ficha'), e = escuelas.find(x => x.id === sel);
  if (!e) { el.hidden = true; return; }
  const c = calc(e), P = Object.fromEntries(c.p.map(x => [x[0], x[1]])), D = k => puedeEditar(e, k) ? '' : 'disabled';
  const lock = esAdmin() ? '' : ' <span class="lock">(lo valida la FEG)</span>';
  const lockV = esAdmin() ? '' : ' <span class="note">(lo carga la FEG)</span>';
  const fecha = e.actualizado_en ? new Date(e.actualizado_en).toLocaleString('es-AR') : '';
  el.hidden = false;
  el.innerHTML = `<div class="fhead"><h2>${esc(e.nombre)}</h2><div><div class="big" style="color:${lvColor(c.lvl)}">${c.score}</div><span class="note">puntos</span></div><span class="lvl ${c.lvl}" style="height:40px;font-size:22px">${c.lvl === 'X' ? 'No habilitada' : 'Nivel ' + c.lvl}</span><button id="cerrar">Cerrar</button><span class="save" id="save">${fecha ? 'Último cambio: ' + esc(fecha) : ''}</span></div>
  <div class="grid">
  <div class="col"><h3>Requisitos obligatorios (${c.reqOk}/6)${lock}</h3>${REQ.map(([k, l]) => `<label class="ck"><input type="checkbox" data-req="${k}" ${e.req[k] ? 'checked' : ''} ${D('req')}><span>${esc(l)}</span></label>`).join('')}
   <h3 style="margin-top:14px">Datos de la escuela</h3>
   ${esAdmin() ? `<label class="campo">Nombre del club<input type="text" data-txt="nombre" value="${esc(e.nombre)}"></label><label class="campo">Nombre corto<input type="text" data-txt="corto" value="${esc(e.corto)}"></label>` : ''}
   <label class="campo">Referente<input type="text" data-txt="referente_nombre" value="${esc(e.referente_nombre)}" ${D('referente_nombre')}></label>
   <label class="campo">Profesor/a<input type="text" data-txt="profesor" value="${esc(e.profesor)}" ${D('profesor')}></label></div>
  <div class="col"><h3>Indicadores</h3>
   ${stepper(e, 'alumnos', 'Alumnos declarados', P['Alumnos activos'], 10)}
   <div class="row"><span>Verificados en la visita${lockV}</span><span class="step"><input inputmode="numeric" data-verif="1" value="${e.alumnos_verificados === null ? '' : e.alumnos_verificados}" placeholder="—" aria-label="Alumnos verificados en la visita" ${D('alumnos_verificados')}></span><span class="pts"></span></div>
   <div class="row"><span>Fecha de la visita</span><input type="date" data-fecha="1" value="${esc(e.visita_fecha || '')}" aria-label="Fecha de la visita" ${D('visita_fecha')}></div>
   ${e.alumnos_verificados !== null && e.alumnos > e.alumnos_verificados * 1.2 ? '<p class="note" style="color:var(--c)">El padrón declarado supera al verificado en más de un 20 %: revisar altas y asistencia.</p>' : ''}
   ${stepper(e, 'nuevos', 'Alumnos nuevos', P['Alumnos nuevos'], 10)}
   <div class="row" style="display:block"><div style="display:flex;justify-content:space-between"><span>Asistencia cargada (marzo a diciembre)</span><span class="pts">${P['Asistencia cargada']}/10</span></div>
    <div class="months">${MESES_SEG.map(i => `<label>${MESES[i]}<input type="checkbox" data-mes="${i}" ${e.meses[i] ? 'checked' : ''} ${D('meses')}></label>`).join('')}</div></div>
   ${stepper(e, 'torneos', 'Torneos internos', P['Torneos internos'], 10)}
   ${stepper(e, 'fechas', 'Fechas Circuito Junior', P['Fechas Circuito Junior'], 15)}
   ${stepper(e, 'captacion', 'Acciones de captación', P['Acciones de captación'], 10)}
   ${stepper(e, 'capacit', 'Capacitaciones profesor', P['Capacitación profesor'], 10)}
   <div class="row"><label class="ck" style="padding:0"><input type="checkbox" data-bool="reglas" ${e.reglas ? 'checked' : ''} ${D('reglas')}><span>Curso de reglas aprobado</span></label><span class="pts">${P['Curso de reglas']}/5</span></div>
   <div class="row"><span>Test de habilidades</span><select data-sel="tests" ${D('tests')}><option value="0">No aplicado</option><option value="1" ${e.tests === 1 ? 'selected' : ''}>1 vez</option><option value="2" ${e.tests === 2 ? 'selected' : ''}>2 veces</option></select><span class="pts">${P['Test de habilidades']}/10</span></div></div>
  <div class="col"><h3>Rendiciones y tramos${lock}</h3>
   ${[0, 1, 2, 3].map(i => `<div class="row"><label class="ck" style="padding:0"><input type="checkbox" data-rend="${i}" ${e.rend[i] ? 'checked' : ''} ${D('rend')}><span>Rendición T${i + 1} en término</span></label>
    <select data-tramo="${i}" aria-label="Estado ${TRAMOS[i]}" ${D('tramos')}>${['pendiente', 'pagado', 'retenido'].map(o => `<option ${e.tramos[i] === o ? 'selected' : ''}>${o}</option>`).join('')}</select></div>`).join('')}
   <p class="note">Rendiciones: ${P['Rendiciones en término']}/10 puntos. Aporte proyectado con el nivel actual: <b>${Math.round(c.aporte)} %</b>.</p>
   <h3 style="margin-top:14px">Línea de base 2026</h3><p class="note" style="margin:0">Padrón: ${e.base2026_padron || '—'} · ${esc(e.base2026_estado || 'sin dato')}</p>
   <h3 style="margin-top:14px">Notas y plan de mejora</h3><textarea data-txt="notas" aria-label="Notas" ${D('notas')}>${esc(e.notas)}</textarea>
   ${esAdmin() ? '<button class="danger" id="borrar-escuela" style="margin-top:12px">Eliminar escuela</button>' : ''}</div>
  </div>`;
}
function render() { kpis(); tabla(); ficha(); }

// ---------- Guardado ----------
async function persistir(id) {
  if (guardando[id]) { timers[id] = setTimeout(() => persistir(id), 400); return; }
  const patch = pendientes[id]; delete pendientes[id]; delete timers[id];
  if (!patch || !Object.keys(patch).length) return;
  guardando[id] = true; setSave('Guardando…');
  const {data, error} = await sb.from('escuelas').update(patch).eq('id', id).select();
  guardando[id] = false;
  if (error || !data || !data.length) {
    msg(error ? 'No se pudo guardar: ' + error.message : 'No tenés permiso para modificar esta escuela.', true);
    await cargarEscuelas(); return;
  }
  const i = escuelas.findIndex(e => e.id === id);
  if (i >= 0 && !pendientes[id]) escuelas[i] = norm(data[0]);
  setSave('Guardado'); msg('');
}
function cambiar(campo, fn, rerender = true) {
  const e = escuelas.find(x => x.id === sel);
  if (!e || !puedeEditar(e, campo)) return;
  fn(e);
  pendientes[e.id] = Object.assign(pendientes[e.id] || {}, {[campo]: e[campo]});
  if (rerender) {
    const a = document.activeElement, key = a && a.dataset ? JSON.stringify(a.dataset) : null;
    render();
    if (key) { const m = [...$('ficha').querySelectorAll('input,select,textarea')].find(x => JSON.stringify(x.dataset) === key); if (m) m.focus(); }
  }
  clearTimeout(timers[e.id]); timers[e.id] = setTimeout(() => persistir(e.id), 700);
}

// ---------- Eventos del tablero ----------
$('tb').addEventListener('click', ev => { const tr = ev.target.closest('tr[data-id]'); if (!tr) return; sel = tr.dataset.id; render(); $('ficha').scrollIntoView({behavior: 'smooth', block: 'start'}); });
$('tb').addEventListener('keydown', ev => { if (ev.key === 'Enter') { const tr = ev.target.closest('tr[data-id]'); if (tr) { sel = tr.dataset.id; render(); } } });
$('filtro').addEventListener('change', tabla);
const F = $('ficha');
let confirmarBorrado = false;
F.addEventListener('click', async ev => {
  const t = ev.target;
  if (t.id === 'cerrar') { sel = null; render(); return; }
  if (t.id === 'borrar-escuela') {
    if (!confirmarBorrado) { confirmarBorrado = true; t.textContent = 'Confirmar: se borra la escuela y sus datos'; setTimeout(() => { confirmarBorrado = false; if (t.isConnected) t.textContent = 'Eliminar escuela'; }, 5000); return; }
    confirmarBorrado = false;
    const {error} = await sb.from('escuelas').delete().eq('id', sel);
    if (error) { msg('No se pudo eliminar: ' + error.message, true); return; }
    escuelas = escuelas.filter(e => e.id !== sel); sel = null; render(); return;
  }
  const k = t.dataset.inc || t.dataset.dec;
  if (k) cambiar(k, e => { e[k] = Math.max(0, e[k] + (t.dataset.inc ? 1 : -1)); });
});
F.addEventListener('change', ev => {
  const t = ev.target, ds = t.dataset;
  if (ds.req) cambiar('req', e => { e.req = {...e.req, [ds.req]: t.checked}; });
  else if (ds.mes) cambiar('meses', e => { e.meses = e.meses.map((v, i) => i === +ds.mes ? t.checked : v); });
  else if (ds.rend) cambiar('rend', e => { e.rend = e.rend.map((v, i) => i === +ds.rend ? t.checked : v); });
  else if (ds.tramo) cambiar('tramos', e => { e.tramos = e.tramos.map((v, i) => i === +ds.tramo ? t.value : v); });
  else if (ds.bool) cambiar(ds.bool, e => { e[ds.bool] = t.checked; });
  else if (ds.sel) cambiar(ds.sel, e => { e[ds.sel] = n(t.value); });
  else if (ds.num) cambiar(ds.num, e => { e[ds.num] = n(t.value); });
  else if (ds.verif) cambiar('alumnos_verificados', e => { e.alumnos_verificados = t.value.trim() === '' ? null : n(t.value); });
  else if (ds.fecha) cambiar('visita_fecha', e => { e.visita_fecha = t.value || null; });
});
F.addEventListener('input', ev => { const ds = ev.target.dataset; if (ds.txt) cambiar(ds.txt, e => { e[ds.txt] = ev.target.value; }, false); });
F.addEventListener('blur', ev => { if (ev.target.dataset.txt) { kpis(); tabla(); } }, true);

$('add').addEventListener('click', () => { $('form-nueva').hidden = false; $('ne-id').focus(); });
$('ne-cancelar').addEventListener('click', () => { $('form-nueva').hidden = true; });
$('form-nueva').addEventListener('submit', async ev => {
  ev.preventDefault();
  const row = {id: $('ne-id').value.trim().toLowerCase(), nombre: $('ne-nombre').value.trim(), corto: $('ne-corto').value.trim(), orden: escuelas.length + 1, temporada: CFG.TEMPORADA || 2027};
  const {data, error} = await sb.from('escuelas').insert(row).select();
  if (error) { msg('No se pudo crear la escuela: ' + error.message, true); return; }
  escuelas.push(norm(data[0])); sel = row.id; $('form-nueva').reset(); $('form-nueva').hidden = true; render(); msg('');
});

// ---------- Usuarios (admin) ----------
async function cargarPerfiles() {
  if (!esAdmin()) return;
  const {data, error} = await sb.from('perfiles').select('*').order('creado_en', {ascending: false});
  if (error) { msg('No se pudieron leer los usuarios: ' + error.message, true); return; }
  perfiles = data;
  const pend = perfiles.filter(p => p.rol === 'pendiente' && p.activo).length;
  $('badge-pend').hidden = !pend; $('badge-pend').textContent = pend;
  usuarios();
}
function usuarios() {
  const opcEsc = sel => `<option value="">—</option>` + escuelas.map(e => `<option value="${esc(e.id)}" ${sel === e.id ? 'selected' : ''}>${esc(e.corto || e.nombre)}</option>`).join('');
  $('tu').innerHTML = perfiles.length ? perfiles.map(p => `<tr data-uid="${esc(p.id)}">
    <td data-l="Usuario"><b>${esc(p.nombre || '(sin nombre)')}</b><br><span class="note">${esc(p.email)}</span></td>
    <td data-l="Rol"><select data-u="rol">${ROLES.map(([v, l]) => `<option value="${v}" ${p.rol === v ? 'selected' : ''}>${l}</option>`).join('')}</select></td>
    <td data-l="Escuela"><select data-u="escuela_id">${opcEsc(p.escuela_id)}</select></td>
    <td data-l="Activo"><input type="checkbox" data-u="activo" ${p.activo ? 'checked' : ''} aria-label="Activo"></td>
    <td data-l="Alta" class="note">${esc(new Date(p.creado_en).toLocaleDateString('es-AR'))}</td>
    <td data-l="">${p.id === perfil.id ? '<span class="note">vos</span>' : '<button class="danger" data-borrar-u>Eliminar</button>'}</td></tr>`).join('')
    : '<tr><td colspan="6" class="note">No hay usuarios.</td></tr>';
}
$('tu').addEventListener('change', async ev => {
  const t = ev.target, tr = t.closest('tr[data-uid]'); if (!tr || !t.dataset.u) return;
  const campo = t.dataset.u, valor = campo === 'activo' ? t.checked : (t.value || null);
  const {error} = await sb.from('perfiles').update({[campo]: valor}).eq('id', tr.dataset.uid);
  if (error) msg('No se pudo actualizar el usuario: ' + error.message, true); else msg('Usuario actualizado.');
  cargarPerfiles();
});
$('tu').addEventListener('click', async ev => {
  const b = ev.target.closest('[data-borrar-u]'); if (!b) return;
  if (!b.dataset.ok) { b.dataset.ok = '1'; b.textContent = 'Confirmar'; setTimeout(() => { if (b.isConnected) { delete b.dataset.ok; b.textContent = 'Eliminar'; } }, 5000); return; }
  const {error} = await sb.rpc('admin_eliminar_usuario', {usuario: b.closest('tr').dataset.uid});
  if (error) msg('No se pudo eliminar: ' + error.message, true); else msg('Usuario eliminado.');
  cargarPerfiles();
});
$('u-recargar').addEventListener('click', cargarPerfiles);

// ---------- Historial (admin) ----------
async function cargarHistorial() {
  if (!esAdmin()) return;
  const sEl = $('h-escuela'), actual = sEl.value;
  sEl.innerHTML = '<option value="">Todas las escuelas</option>' + escuelas.map(e => `<option value="${esc(e.id)}" ${actual === e.id ? 'selected' : ''}>${esc(e.corto || e.nombre)}</option>`).join('');
  let q = sb.from('escuelas_historial').select('id,escuela_id,cambiado_en,email,datos').order('cambiado_en', {ascending: false}).limit(300);
  if (actual) q = q.eq('escuela_id', actual);
  const {data, error} = await q;
  if (error) { msg('No se pudo leer el historial: ' + error.message, true); return; }
  historial = data;
  $('th').innerHTML = historial.length ? historial.map(h => { const d = norm(h.datos), c = calc(d); return `<tr>
    <td data-l="Fecha">${esc(new Date(h.cambiado_en).toLocaleString('es-AR'))}</td><td data-l="Escuela">${esc(d.corto || d.nombre)}</td>
    <td data-l="Usuario">${esc(h.email || 'sistema')}</td><td data-l="Alumnos" class="r">${alumnosEf(d)}</td><td data-l="Puntaje" class="r">${c.score}</td><td data-l="Nivel"><span class="lvl ${c.lvl}">${LV[c.lvl]}</span></td></tr>`; }).join('')
    : '<tr><td colspan="6" class="note">Sin cambios registrados.</td></tr>';
}
$('h-escuela').addEventListener('change', cargarHistorial);
$('h-recargar').addEventListener('click', cargarHistorial);

// ---------- Descargas ----------
const hoy = () => new Date().toISOString().slice(0, 10);
function filasTablero() {
  return escuelas.map(e => { const c = calc(e), P = Object.fromEntries(c.p.map(x => [x[0], x[1]])); return {
    'Club': e.nombre, 'Nombre corto': e.corto, 'Requisitos (de 6)': c.reqOk, 'Habilitada': c.hab ? 'Sí' : 'No',
    ...Object.fromEntries(REQ.map(([k, l]) => ['Req: ' + l, e.req[k] ? 'Sí' : 'No'])),
    'Alumnos declarados': e.alumnos, 'Alumnos verificados en visita': e.alumnos_verificados === null ? '' : e.alumnos_verificados, 'Fecha de visita': e.visita_fecha || '', 'Alumnos nuevos': e.nuevos, 'Meses con asistencia (mar-dic)': MESES_SEG.filter(i => e.meses[i]).length,
    'Torneos internos': e.torneos, 'Fechas Circuito Junior': e.fechas, 'Acciones de captación': e.captacion,
    'Capacitaciones profesor': e.capacit, 'Curso de reglas': e.reglas ? 'Sí' : 'No', 'Test de habilidades (veces)': e.tests,
    'Rendiciones en término (de 4)': e.rend.filter(Boolean).length,
    ...Object.fromEntries(c.p.map(([l, v, m]) => [`Pts ${l} (/${m})`, v])),
    'Puntaje total': c.score, 'Nivel': LV[c.lvl], 'Aporte proyectado %': Math.round(c.aporte),
    'Tramo 1': e.tramos[0], 'Tramo 2': e.tramos[1], 'Tramo 3': e.tramos[2], 'Tramo 4': e.tramos[3],
    'Referente': e.referente_nombre, 'Profesor/a': e.profesor, 'Padrón 2026': e.base2026_padron, 'Situación 2026': e.base2026_estado, 'Notas': e.notas }; });
}
function bajar(nombre, blob) { const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = nombre; document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000); }
function xlsx(nombre, hojas) {
  if (!window.XLSX) { msg('La librería de Excel todavía no cargó; probá de nuevo en unos segundos.', true); return; }
  const wb = XLSX.utils.book_new();
  for (const [hoja, filas] of hojas) XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(filas.length ? filas : [{'Sin datos': ''}]), hoja);
  XLSX.writeFile(wb, nombre);
}
async function todoHistorial() {
  const out = []; for (let desde = 0; ; desde += 1000) {
    const {data, error} = await sb.from('escuelas_historial').select('escuela_id,cambiado_en,email,datos').order('cambiado_en', {ascending: false}).range(desde, desde + 999);
    if (error) throw error; out.push(...data); if (data.length < 1000) return out;
  }
}
document.querySelector('#tab-descargas').addEventListener('click', async ev => {
  const b = ev.target.closest('[data-desc]'); if (!b) return;
  try {
    const tipo = b.dataset.desc;
    if (tipo === 'tablero-xlsx') xlsx(`escuelas-feg-${hoy()}.xlsx`, [['Escuelas', filasTablero()]]);
    if (tipo === 'tablero-csv') {
      const filas = filasTablero(), cols = Object.keys(filas[0] || {});
      const txt = [cols, ...filas.map(f => cols.map(c => f[c]))].map(r => r.map(v => '"' + String(v ?? '').replace(/"/g, '""') + '"').join(',')).join('\r\n');
      bajar(`escuelas-feg-${hoy()}.csv`, new Blob(['﻿' + txt], {type: 'text/csv;charset=utf-8'}));
    }
    if (tipo === 'usuarios-xlsx') { await cargarPerfiles(); xlsx(`usuarios-feg-${hoy()}.xlsx`, [['Usuarios', perfiles.map(p => ({'Email': p.email, 'Nombre': p.nombre, 'Rol': p.rol, 'Escuela': (escuelas.find(e => e.id === p.escuela_id) || {}).nombre || '', 'Activo': p.activo ? 'Sí' : 'No', 'Alta': new Date(p.creado_en).toLocaleString('es-AR')}))]]); }
    if (tipo === 'historial-xlsx') { b.disabled = true; const h = await todoHistorial(); b.disabled = false; xlsx(`historial-feg-${hoy()}.xlsx`, [['Historial', h.map(x => { const d = norm(x.datos), c = calc(d); return {'Fecha': new Date(x.cambiado_en).toLocaleString('es-AR'), 'Escuela': d.nombre, 'Usuario': x.email || 'sistema', 'Alumnos': alumnosEf(d), 'Nuevos': d.nuevos, 'Puntaje': c.score, 'Nivel': LV[c.lvl], 'Tramos': d.tramos.join(' / '), 'Notas': d.notas}; })]]); }
    if (tipo === 'backup-json') { await cargarPerfiles(); bajar(`backup-feg-${hoy()}.json`, new Blob([JSON.stringify({fecha: new Date().toISOString(), escuelas, perfiles}, null, 2)], {type: 'application/json'})); }
  } catch (e) { b.disabled = false; msg('No se pudo generar la descarga: ' + (e.message || e), true); }
});

// ---------- Cuenta ----------
function cuenta() {
  const r = ROLES.find(([v]) => v === perfil.rol), e = escuelas.find(x => x.id === perfil.escuela_id);
  $('c-datos').textContent = `${perfil.email} · Rol: ${r ? r[1] : perfil.rol}${e ? ' · Escuela: ' + e.nombre : ''}`;
  $('c-nombre').value = perfil.nombre || '';
}
$('form-cuenta').addEventListener('submit', async ev => {
  ev.preventDefault();
  const {error} = await sb.from('perfiles').update({nombre: $('c-nombre').value.trim()}).eq('id', perfil.id);
  if (error) msg('No se pudo guardar: ' + error.message, true); else { perfil.nombre = $('c-nombre').value.trim(); $('quien').textContent = perfil.nombre || perfil.email; msg('Nombre guardado.'); }
});
$('form-cuenta-clave').addEventListener('submit', async ev => {
  ev.preventDefault();
  const {error} = await sb.auth.updateUser({password: $('c-pass').value});
  if (error) msg('No se pudo cambiar la contraseña: ' + error.message, true); else { $('c-pass').value = ''; msg('Contraseña cambiada.'); }
});
$('salir').addEventListener('click', () => sb && sb.auth.signOut());

// ---------- Acceso ----------
let modo = 'entrar';
for (const b of document.querySelectorAll('[data-modo]')) b.addEventListener('click', () => {
  modo = b.dataset.modo;
  for (const x of document.querySelectorAll('[data-modo]')) x.classList.toggle('on', x === b);
  $('lbl-nombre').hidden = modo !== 'registro';
  $('l-btn').textContent = modo === 'registro' ? 'Crear usuario' : 'Ingresar';
  $('l-pass').autocomplete = modo === 'registro' ? 'new-password' : 'current-password';
});
$('form-login').addEventListener('submit', async ev => {
  ev.preventDefault(); if (!sb) return;
  const email = $('l-email').value.trim(), password = $('l-pass').value;
  $('l-btn').disabled = true;
  if (modo === 'registro') {
    const {data, error} = await sb.auth.signUp({email, password, options: {data: {nombre: $('l-nombre').value.trim()}, emailRedirectTo: location.origin + location.pathname}});
    if (error) msg('No se pudo crear el usuario: ' + error.message, true);
    else if (!data.session) msg('Te enviamos un correo para confirmar tu email. Después ingresá y esperá que un administrador te asigne el rol.');
  } else {
    const {error} = await sb.auth.signInWithPassword({email, password});
    if (error) msg(error.message === 'Invalid login credentials' ? 'Email o contraseña incorrectos.' : 'No se pudo ingresar: ' + error.message, true);
  }
  $('l-btn').disabled = false;
});
$('l-olvido').addEventListener('click', async () => {
  const email = $('l-email').value.trim();
  if (!email) { msg('Escribí tu email y volvé a tocar "Olvidé mi contraseña".', true); return; }
  const {error} = await sb.auth.resetPasswordForEmail(email, {redirectTo: location.origin + location.pathname});
  msg(error ? 'No se pudo enviar el correo: ' + error.message : 'Si el email está registrado, te llega un enlace para crear una contraseña nueva.', !!error);
});
$('form-clave').addEventListener('submit', async ev => {
  ev.preventDefault();
  const {error} = await sb.auth.updateUser({password: $('n-pass').value});
  if (error) { msg('No se pudo guardar: ' + error.message, true); return; }
  msg('Contraseña actualizada.'); history.replaceState(null, '', location.pathname); iniciar();
});
}
