// Everything written on top of the picture: start, display while riding, pause, result.

const $ = (id) => document.getElementById(id);
export const LEVELS = ['Klötze', 'Formen', 'Materialien', 'Licht und Schatten', 'Himmel und Dunst', 'Wolken und Nebelmeer', 'Eis und Wasser', 'Schneestaub', 'Tempo und Kamera', 'Filmfarben'];
const STEPS = ['Die Berge falten sich, 100.000 Regentropfen graben Rinnen', 'Fels, Schnee und Wald entstehen', 'Die Botin macht ihr Schneerad fertig', 'Nebel füllt das Tal', 'Das Bild wird auf dein Display eingestellt'];
const num = (n) => Math.floor(n).toString().replace(/\B(?=(\d{3})+(?!\d))/g, '.');
const css = (c) => `rgb(${c.map((x) => Math.round(Math.pow(Math.min(1, x * 1.25), 1 / 2.2) * 255)).join(',')})`;
const KEY = 'lawinenpost-1';

export class UI {
  constructor() { this.saved = { best: 0, far: 0, total: 0, coat: 0, mute: false, seen: 0 }; try { Object.assign(this.saved, JSON.parse(localStorage.getItem(KEY) || '{}')); } catch {} this.q = []; this.last = {}; }
  save() { try { localStorage.setItem(KEY, JSON.stringify(this.saved)); } catch {} }
  set(id, v) { if (this.last[id] !== v) { this.last[id] = v; $(id).textContent = v; } }
  load(p, s) { $('bar').style.setProperty('--p', p); this.set('loadtext', STEPS[s]); $('bar').setAttribute('aria-valuenow', Math.round(p * 100)); }
  fail(e) { $('load').classList.add('bad'); $('loadtext').textContent = e ? 'Das Spiel konnte nicht starten. Lade die Seite neu.' : 'Dieses Gerät zeigt hier kein WebGL 2. Öffne das Spiel in einem aktuellen Browser.'; }
  show(s) { document.body.dataset.s = s; if (s === 'menu') { $('best').textContent = this.saved.best ? `Bestwert ${num(this.saved.best)} Punkte, ${num(this.saved.far)} m` : 'Wischen lenkt, Tippen springt. Am Computer: Pfeiltasten und Leertaste.'; this.coats(this.C); } const f = { menu: 'go', pause: 'resume', over: 'again' }[s]; if (f && matchMedia('(pointer: fine)').matches) $(f).focus({ preventScroll: true, focusVisible: false }); }
  bind(a, C) {
    this.C = C; this.a = a; const on = (id, f) => $(id).addEventListener('click', f); on('go', a.start); on('again', a.again); on('home', a.home); on('resume', a.resume); on('pausebtn', a.pause); on('restart', a.again); on('snd', a.mute); on('snd2', a.mute); on('bench', async (e) => { const b = $('bench'); if (b.disabled) return; b.disabled = true; $('rates').hidden = false; await a.bench(); b.disabled = false; });
    if ($('share')) on('share', () => this.share());
    for (const id of ['lv1', 'lv2']) { const r = $(id); r.addEventListener('input', () => a.level(+r.value)); } on('lvchip', () => a.level((+$('lv1').value + 1) % 10));
    $('rates').innerHTML = LEVELS.map((n, i) => `<li><span>${i} ${n}</span><b id="r${i}">…</b></li>`).join(''); this.sound(this.saved.mute);
  }
  benchRow(l, f) { const e = $('r' + l); e.textContent = f === null ? 'misst …' : `${Math.round(f)} Bilder/s`; }
  sound(m) { for (const id of ['snd', 'snd2']) { $(id).setAttribute('aria-pressed', m ? 'false' : 'true'); $(id).querySelector('span').textContent = m ? 'Ton aus' : 'Ton an'; } }
  level(l) { for (const id of ['lv1', 'lv2']) $(id).value = l; for (const id of ['ln1', 'ln2']) $(id).textContent = `${l} ${LEVELS[l]}`; $('lvchip').textContent = l; $('lvchip').setAttribute('aria-label', `Grafik-Level ${l}, ${LEVELS[l]}. Antippen für das nächste`); }
  coats(C) { const t = this.saved.total; $('coats').innerHTML = C.map((c, i) => `<button type="button" id="coat${i}" ${t < c.need ? 'disabled' : ''} aria-pressed="${i === this.saved.coat}" aria-label="Farbe ${c.name}${t < c.need ? `, ab ${c.need} zugestellten Briefen` : ''}" style="--a:${css(c.c[0])};--b:${css(c.c[1])}"><i></i><small>${t < c.need ? c.need : ''}</small></button>`).join(''); C.forEach((_, i) => $('coat' + i).addEventListener('click', () => this.a.coat(i))); const nx = C.find((c) => c.need > t); $('coatinfo').textContent = nx ? `Mantel ${C[this.saved.coat].name}. Noch ${nx.need - t} Briefe zustellen für ${nx.name}.` : `Mantel ${C[this.saved.coat].name}`; }
  hud(g, s) { if (s !== 'run' && s !== 'pause') return; this.set('dist', num(g.dist)); this.set('let', String(g.letters)); this.set('del', String(g.delivered)); const gap = Math.max(0, Math.round(g.gap)); this.set('gap', `${gap} m`); const near = gap < 24; if (this.last.near !== near) { this.last.near = near; $('ava').classList.toggle('near', near); } const p = Math.round((1 - Math.min(1, gap / 82)) * 100); if (this.last.p !== p) { this.last.p = p; $('ava').style.setProperty('--g', p / 100); } }
  hint() { if (this.saved.seen > 2) return; this.saved.seen++; this.save(); const h = $('hint'); h.classList.add('on'); setTimeout(() => h.classList.remove('on'), 5200); }
  // website only: hands the result and the address to the share sheet, or copies them where there is none
  async share() {
    const b = $('share'), url = document.querySelector('link[rel=canonical]')?.href || location.href.split(/[?#]/)[0], text = this.said || 'Lawinenpost: Bring die Briefe ins Tal, bevor die Lawine dich einholt.';
    if (navigator.share) { try { await navigator.share({ title: 'Lawinenpost', text, url }); return; } catch (e) { if (e.name === 'AbortError') return; } }
    try { await navigator.clipboard.writeText(`${text} ${url}`); b.textContent = 'Link kopiert'; } catch { b.textContent = url.replace('https://', ''); }
    clearTimeout(this.st); this.st = setTimeout(() => (b.textContent = 'Teilen'), 4000);
  }
  toast(a, b, kind = 0) { const t = $('toast'); t.textContent = ''; const s = document.createElement('span'); s.textContent = a; t.append(s); if (b) { const e = document.createElement('b'); e.textContent = b; t.append(e); } t.className = 'on k' + kind; clearTimeout(this.tt); this.tt = setTimeout(() => (t.className = ''), kind === 1 ? 950 : 2100); }
  hurt() { $('toast').className = ''; $('hint').classList.remove('on'); }
  fps(f, px) { this.set('fps', `${Math.round(f)} Bilder/s${px ? ` bei ${px[0]} × ${px[1]} Pixeln` : ''}`); }
  result(g, best, C) {
    const m = num(g.dist); $('oh').textContent = best ? 'Neuer Bestwert' : g.why === 'lawine' ? 'Eingeholt' : 'Gestürzt';
    $('ow').textContent = { lawine: `Nach ${m} Metern war die Lawine schneller.`, tree: `Eine Fichte stand im Weg. ${m} Meter weit bist du gekommen.`, rock: `Der Fels war härter. ${m} Meter weit bist du gekommen.`, post: `Der Pfosten der Station stand im Weg. ${m} Meter weit bist du gekommen.`, wall: `Die Scheunenwand hielt stand. ${m} Meter weit bist du gekommen.` }[g.why] || `${m} Meter weit bist du gekommen.`;
    this.said = `Ich bin mit der Lawinenpost ${m} Meter weit gekommen und habe ${g.delivered === 1 ? 'einen Brief' : g.delivered ? `${g.delivered} Briefe` : 'keinen Brief'} zugestellt. Kommst du weiter?`;
    $('osc').textContent = num(g.score); $('ode').textContent = `${g.delivered}`; $('olo').textContent = `${g.letters}`; $('obe').textContent = num(this.saved.best); this.show('over'); }
}
