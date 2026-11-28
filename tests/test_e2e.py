"""JoyTune: testes de ponta a ponta com controle simulado.

Uso: pip install playwright && playwright install chromium && python tests/test_e2e.py
Para usar o Chrome instalado no sistema, defina CHROME=/caminho/do/chrome.
"""
import os, sys, subprocess, time
from pathlib import Path
from playwright.sync_api import sync_playwright

HERE = Path(__file__).resolve().parent
ROOT = HERE.parent / 'public'
PORT = int(os.environ.get('PORT', 8765))
URL = f'http://localhost:{PORT}/'
OUT = HERE / 'out'; OUT.mkdir(exist_ok=True)
# Servidor com as mesmas regras do _headers do Cloudflare (inclusive a CSP)
srv = subprocess.Popen([sys.executable, str(HERE / 'serve.py'), str(PORT)], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
time.sleep(0.6)

# Controle falso: substitui navigator.getGamepads. Os testes mexem nos botões e eixos como um controle de verdade.
FAKE = """
(() => {
  window.__mk = (id, mapping, nb, axes) => ({ id, index: 0, connected: true, mapping, timestamp: 1,
    axes: axes.slice(), buttons: Array.from({length: nb}, () => ({ pressed: false, touched: false, value: 0 })) });
  window.__pad = null;
  window.__padOn = () => { window.__pad = window.__mk('Xbox 360 Controller (XInput STANDARD GAMEPAD)', 'standard', 17, [0,0,0,0]); };
  window.__padGS = () => { window.__pad = window.__mk('GameSir-T4 (Vendor: 3537 Product: 1010)', '', 11, [0,0,-1,0,0,-1,1.2857]); };
  window.__padOff = () => { window.__pad = null; };
  window.__btn = (i, v) => { const b = window.__pad.buttons[i]; b.value = v; b.pressed = v > 0.5; window.__pad.timestamp = performance.now(); };
  window.__axis = (i, v) => { window.__pad.axes[i] = v; window.__pad.timestamp = performance.now(); };
  navigator.getGamepads = () => [window.__pad, null, null, null];
  window.__csp = []; document.addEventListener('securitypolicyviolation', e => window.__csp.push(e.violatedDirective + ' ' + e.blockedURI));
})();
"""
# Nível de áudio medido no analisador de cada canal do mixer (RMS) e pico para sons curtos.
RMS = """
async ([ms, ch]) => { const E = window.__joytune.E, a = ch ? E.ch[ch].an : E.masterAn, buf = new Float32Array(a.fftSize); let peak = 0; const t0 = performance.now();
  while (performance.now() - t0 < ms) { a.getFloatTimeDomainData(buf); let s = 0; for (const x of buf) s += x * x; peak = Math.max(peak, Math.sqrt(s / buf.length)); await new Promise(r => setTimeout(r, 15)); }
  return peak; }
"""
PEAK = """
async ([ms, ch]) => { const a = window.__joytune.E.ch[ch].an, buf = new Float32Array(a.fftSize); let peak = 0; const t0 = performance.now();
  while (performance.now() - t0 < ms) { a.getFloatTimeDomainData(buf); for (const x of buf) peak = Math.max(peak, Math.abs(x)); await new Promise(r => setTimeout(r, 4)); }
  return peak; }
"""
results = []
def check(name, cond, detail=''):
    results.append((name, bool(cond)))
    print(('PASS ' if cond else 'FAIL ') + name + (f'  [{detail}]' if detail != '' else ''))
def tap(pg, i, ms=60):
    pg.evaluate(f'window.__btn({i}, 1)'); pg.wait_for_timeout(ms); pg.evaluate(f'window.__btn({i}, 0)'); pg.wait_for_timeout(60)
J = lambda pg, expr: pg.evaluate(f'window.__joytune.{expr}')
rms = lambda pg, ms, ch=None: pg.evaluate(RMS, [ms, ch])
has = lambda pg, sel, cls: pg.evaluate(f'(() => {{ const e = document.querySelector({sel!r}); return !!e && e.classList.contains({cls!r}); }})()')
attr = lambda pg, sel, a: pg.evaluate(f'(() => {{ const e = document.querySelector({sel!r}); return e && e.getAttribute({a!r}); }})()')
txt = lambda pg, sel: pg.inner_text(sel).strip()
def wait_js(pg, expr, timeout=8000):
    """Espera uma expressão ficar verdadeira. Não usa wait_for_function: ela cria código com eval, e a CSP do app bloqueia."""
    t0 = time.time()
    while time.time() - t0 < timeout / 1000:
        try:
            if pg.evaluate(expr): return True
        except Exception:   # a página pode estar recarregando bem nessa hora
            pass
        pg.wait_for_timeout(100)
    return False
def pick(pg, ch, value):
    pg.evaluate(f"(() => {{ const s = document.querySelector('#panel-mix .ch[data-ch={ch}] select'); s.value = '{value}'; s.dispatchEvent(new Event('change')); }})()")
def fader(pg, ch, value):
    pg.evaluate(f"(() => {{ const f = document.querySelector('#panel-mix .ch[data-ch={ch}] .fader'); f.value = {value}; f.dispatchEvent(new Event('input')); }})()")
ARGS = ['--autoplay-policy=no-user-gesture-required']
CHROME = os.environ.get('CHROME') or None

try:
  with sync_playwright() as p:
    br = p.chromium.launch(executable_path=CHROME, headless=True, args=ARGS)
    ctx = br.new_context(viewport={'width': 1440, 'height': 900}, color_scheme='light')
    pg = ctx.new_page(); errors = []; requests = []
    pg.on('pageerror', lambda e: errors.append(str(e)))
    pg.on('console', lambda m: errors.append(m.text) if m.type == 'error' else None)
    pg.on('request', lambda r: requests.append(r.url))
    pg.add_init_script(FAKE)
    pg.goto(URL); pg.wait_for_timeout(800)
    pg.screenshot(path=str(OUT / '01-inicio.png'))

    # --- Início ---
    check('aviso pede para ativar o som', pg.is_visible('#btn-start'))
    check('sem 3D: nenhum canvas nem three.js', pg.evaluate("!document.querySelector('canvas')") and not any('three' in u for u in requests))
    check('esquema 2D desenhado em SVG', pg.evaluate("document.querySelectorAll('#schem [data-k]').length") >= 17)
    pg.click('#btn-start'); pg.wait_for_timeout(500)
    check('áudio liberado', J(pg, 'E.ctx.state') == 'running')
    pg.evaluate('window.__padOn()'); pg.wait_for_timeout(300)
    check('controle aparece na barra superior', 'Xbox 360 Controller' in txt(pg, '#conn-name') and has(pg, '#conn-led', 'on'), txt(pg, '#conn-name'))
    check('dica inicial: segure A e aperte RT', 'Segure A' in txt(pg, '#param-val') and has(pg, '#schem [data-k=b0]', 'cue'), txt(pg, '#param-val'))
    m = J(pg, 'cfg.map')
    bound = {f"b{v['i']}" for v in m.values() if v and v['t'] == 'b'} | {f"s{v['x']}" for v in m.values() if v and v['t'] == 's'}
    missing = [f'b{i}' for i in range(17) if f'b{i}' not in bound] + [s for s in ('s0', 's2') if s not in bound]
    check('todos os 17 botões e 2 sticks têm função', not missing, ','.join(missing))
    snap1 = pg.evaluate("document.querySelector('#schem').innerHTML"); pg.wait_for_timeout(700)
    check('esquema parado quando o controle está parado', snap1 == pg.evaluate("document.querySelector('#schem').innerHTML"))

    # --- Esquema reflete o controle ---
    pg.evaluate('window.__btn(0, 1)'); pg.wait_for_timeout(120)
    check('apertar A acende o A no esquema', has(pg, '#schem [data-k=b0]', 'on'))
    pg.evaluate('window.__btn(0, 0)'); pg.wait_for_timeout(120)
    check('soltar A volta ao normal', not has(pg, '#schem [data-k=b0]', 'on'))
    heights = []
    for v in (0.25, 0.5, 1):
        pg.evaluate(f'window.__btn(7, {v})'); pg.wait_for_timeout(100); heights.append(float(pg.evaluate("document.querySelectorAll('#schem .sch-fill')[1].getAttribute('height')")))
    pg.evaluate('window.__btn(7, 0)'); pg.wait_for_timeout(100)
    check('gatilho preenche na proporção da pressão', heights[0] < heights[1] < heights[2] and abs(heights[2] - 40) < .6, heights)
    check('gatilho solto esvazia', float(pg.evaluate("document.querySelectorAll('#schem .sch-fill')[1].getAttribute('height')")) == 0)
    pg.evaluate('window.__btn(7, .6)'); pg.wait_for_timeout(120)
    check('Entrada mostra RT, Fôlego e a pressão', txt(pg, '#in-ctl') == 'RT' and 'Fôlego' in txt(pg, '#in-fn') and '60%' in txt(pg, '#in-detail'), f"{txt(pg, '#in-ctl')} {txt(pg, '#in-fn')} {txt(pg, '#in-detail')}")
    check('legenda do RT acende', pg.evaluate("[...document.querySelectorAll('#labels .lbl.on')].some(l => l.textContent.includes('Fôlego'))"))
    pg.evaluate('window.__btn(7, 0); window.__axis(2, 1)'); pg.wait_for_timeout(120)
    cap = pg.evaluate("document.querySelectorAll('#schem .sch-cap')[1].getAttribute('transform')")
    check('stick direito acompanha o movimento', cap == 'translate(20 0)', cap)
    pg.evaluate('window.__axis(2, 0); window.__btn(13, 1); window.__btn(4, 1)'); pg.wait_for_timeout(120)
    check('D-pad e LB acendem no esquema', has(pg, '#schem [data-k=b13]', 'on') and has(pg, '#schem [data-k=b4]', 'on'))
    pg.evaluate('window.__btn(13, 0); window.__btn(4, 0)'); pg.wait_for_timeout(300)

    # --- Ritmo: bateria, baixo e acompanhamento nos seus canais ---
    tap(pg, 8)
    check('View liga o ritmo', J(pg, 'R.on') and has(pg, '#btn-play', 'on'))
    pg.wait_for_timeout(400)
    b, d, h = rms(pg, 1600, 'bass'), rms(pg, 600, 'drums'), rms(pg, 1600, 'harm')
    check('ritmo toca bateria, baixo e acompanhamento', b > .01 and d > .01 and h > .005, f'baixo {b:.3f} bat {d:.3f} harm {h:.3f}')
    slots = set()
    for _ in range(12): slots.add(J(pg, 'S.chordSlot')); pg.wait_for_timeout(450)
    check('Jam troca acordes com o ritmo', len(slots) >= 2, sorted(slots))
    check('progressão marca o acorde atual', pg.evaluate("!!document.querySelector('#prog li.on')"))
    pg.screenshot(path=str(OUT / '02-tocando-ritmo.png'))

    # --- Mixer ---
    pg.click('#panel-mix .ch[data-ch=drums] .mute'); pg.wait_for_timeout(150)
    dm = rms(pg, 600, 'drums')
    check('mudo na bateria silencia o canal', dm < .002 and J(pg, 'cfg.mix.drums.m'), f'{dm:.4f}')
    pg.click('#panel-mix .ch[data-ch=drums] .mute'); pg.wait_for_timeout(100)
    fader(pg, 'bass', 0); pg.wait_for_timeout(200)
    bz = rms(pg, 1200, 'bass')
    check('fader do baixo no zero silencia o baixo', bz < .002 and J(pg, 'cfg.mix.bass.v') == 0, f'{bz:.4f}')
    check('último ajuste aparece na faixa Agora', 'Volume de Baixo' in txt(pg, '#param-label'), txt(pg, '#param-label'))
    fader(pg, 'bass', 70)
    pg.wait_for_timeout(300)
    check('medidores do mixer se movem', pg.evaluate("[...document.querySelectorAll('#panel-mix .lvl i')].some(i => parseFloat(i.style.width) < 90)"))
    tap(pg, 8); pg.wait_for_timeout(600)
    check('View para o ritmo', not J(pg, 'R.on'))

    # --- Segurar = toca; RT = fôlego ---
    pg.evaluate('window.__joytune.setChordSlot(0, false)')
    pg.evaluate('window.__btn(0, 1)'); pg.wait_for_timeout(350)
    hold = rms(pg, 200, 'lead')
    check('segurar A sem RT sustenta a nota', hold > 0.02 and J(pg, 'S.sounding'), f'{hold:.3f}')
    check('nota executada aparece na faixa Agora', txt(pg, '#now-note') == 'C4' and 'Para começar' not in txt(pg, '#param-label'), txt(pg, '#now-note'))
    pg.evaluate('window.__btn(0, 0)'); pg.wait_for_timeout(350)
    off = rms(pg, 120, 'lead')
    check('soltar A sem RT encerra', off < 0.01 and not J(pg, 'S.sounding'), f'{off:.4f}')
    pg.evaluate('window.__btn(7, 0.8); window.__btn(0, 1)'); pg.wait_for_timeout(150); pg.evaluate('window.__btn(0, 0)'); pg.wait_for_timeout(250)
    keep = rms(pg, 150, 'lead')
    check('com RT a nota continua após soltar o botão', keep > 0.02 and J(pg, 'S.sounding'), f'{keep:.3f}')
    pg.evaluate('window.__btn(7, 0.2)'); pg.wait_for_timeout(150); lo = rms(pg, 150, 'lead')
    pg.evaluate('window.__btn(7, 1)'); pg.wait_for_timeout(150); hi = rms(pg, 150, 'lead')
    check('mais RT = mais volume', hi > lo * 1.3, f'{lo:.3f} -> {hi:.3f}')
    check('barra de fôlego acompanha o gatilho', pg.evaluate("parseFloat(document.querySelector('#air-bar').style.width)") > 90)
    m1 = J(pg, 'S.leadMidi'); pg.evaluate('window.__btn(3, 1)'); pg.wait_for_timeout(80); m2 = J(pg, 'S.leadMidi')
    check('Y muda a nota em legato', m2 > m1, f'{m1}->{m2}')
    pg.evaluate('window.__btn(5, 1)'); pg.wait_for_timeout(60); m3 = J(pg, 'S.leadMidi')
    check('RB oitava acima', m3 == m2 + 12, f'{m2}->{m3}')
    pg.evaluate('window.__btn(5, 0); window.__btn(3, 0)'); pg.wait_for_timeout(60)
    pg.select_option('#duet', 'third'); pg.wait_for_timeout(200)
    d2 = J(pg, 'S.duetMidi'); lead = J(pg, 'S.leadMidi')
    check('dueto em terças toca uma voz abaixo', d2 is not None and 2 < lead - d2 < 6, f'{lead} / {d2}')
    pg.select_option('#duet', 'off'); pg.wait_for_timeout(100)
    quiet = []
    for inst in ['sax', 'trumpet', 'clarinet', 'flute', 'harmonica', 'violin', 'synth']:
        pick(pg, 'lead', inst); pg.wait_for_timeout(150)
        v = rms(pg, 150, 'lead')
        if v < .015: quiet.append(f'{inst}:{v:.3f}')
    check('os 7 timbres do solo soam', not quiet, quiet)
    pick(pg, 'lead', 'sax')
    tap(pg, 11, 40); pg.wait_for_timeout(650)
    fall = rms(pg, 120, 'lead')
    check('R3 faz a queda e a nota some mesmo com RT', fall < 0.01 and not J(pg, 'S.sounding'), f'{fall:.4f}')
    pg.evaluate('window.__btn(7, 0)'); pg.wait_for_timeout(100)
    pg.evaluate('window.__btn(2, 1)'); pg.wait_for_timeout(200)
    check('depois da queda volta a tocar', J(pg, 'S.sounding'))
    pg.evaluate('window.__btn(2, 0)'); pg.wait_for_timeout(250)

    # --- Bateria nos 3 kits ---
    for kit in ['acoustic', 'tr808', 'lofi']:
        pick(pg, 'drums', kit)
        hits = []
        for bank in (0, 1):
            if bank: pg.evaluate('window.__btn(4, 1)')
            for i in (13, 14, 15, 12):
                pg.evaluate(f'window.__btn({i}, 1)'); hits.append(pg.evaluate(PEAK, [90, 'drums'])); pg.evaluate(f'window.__btn({i}, 0)'); pg.wait_for_timeout(200)
            if bank: pg.evaluate('window.__btn(4, 0)')
        check(f'kit {kit}: 8 sons de bateria', all(h > 0.03 for h in hits), ' '.join(f'{h:.2f}' for h in hits))

    # --- Harmonia ---
    quiet = []
    for hi_ in ['brass', 'epiano', 'organ', 'strings', 'pad']:
        pick(pg, 'harm', hi_); pg.wait_for_timeout(100)
        pg.evaluate('window.__btn(6, 0.9)'); pg.wait_for_timeout(700); v = rms(pg, 150, 'harm'); pg.evaluate('window.__btn(6, 0)'); pg.wait_for_timeout(250)
        if v < .01: quiet.append(f'{hi_}:{v:.3f}')
    check('LT sopra a harmonia nos 5 timbres', not quiet, quiet)
    v1 = J(pg, 'S.voicing'); pg.evaluate('window.__joytune.setChordSlot(1, false)'); v2 = J(pg, 'S.voicing')
    moved = sum(abs(a - b) for a, b in zip(v1, v2))
    check('condução de vozes: troca de acorde com pouco movimento', moved <= 8, f'{v1} -> {v2} ({moved})')
    pg.wait_for_timeout(100)
    uniq = len({(J(pg, 'S.chord.rootPc') + i) % 12 for i in J(pg, 'S.chord.iv')})
    check('painel mostra o acorde e as notas dele (sem repetir a oitava)', txt(pg, '#chord') == J(pg, 'S.chord.name') and len(pg.query_selector_all('#tones span')) == uniq, f"{txt(pg, '#chord')} {uniq}")
    check('anel marca o acorde do stick', pg.evaluate("[...document.querySelectorAll('#ring .rc')].findIndex(b => b.classList.contains('on'))") == 1)
    pg.click('.switch-row:has(#ext)'); pg.wait_for_timeout(80); v9 = J(pg, 'S.voicing'); ch = J(pg, 'S.chord')
    check('acordes com 9ª incluem a nona', any((n - ch['rootPc'] - 2) % 12 == 0 for n in v9) and len(pg.query_selector_all('#tones span')) == uniq + 1, v9)
    pg.click('.switch-row:has(#ext)')
    pg.click('#ring .rc:nth-of-type(3)'); pg.wait_for_timeout(80)
    check('clicar no anel escolhe o acorde', J(pg, 'S.chordSlot') == 2)

    # --- Jam, instrumento, gravação ---
    jam0 = J(pg, 'cfg.jam'); tap(pg, 10); jam1 = J(pg, 'cfg.jam')
    check('L3 liga/desliga a Jam', jam1 != jam0, f'{jam0}->{jam1}')
    if not jam1: tap(pg, 10)
    check('Jam ligada inicia o ritmo', J(pg, 'cfg.jam') and J(pg, 'R.on'))
    pg.evaluate('window.__axis(0, 1)'); pg.wait_for_timeout(60); pg.evaluate('window.__axis(0, 0)'); pg.wait_for_timeout(60)
    check('mexer no stick de acordes desliga a Jam', not J(pg, 'cfg.jam') and not pg.is_checked('#jam'))
    tap(pg, 8)
    inst0 = J(pg, 'cfg.inst'); tap(pg, 9); pg.wait_for_timeout(80)
    inst1 = J(pg, 'cfg.inst')
    check('Menu troca o instrumento e o mixer acompanha', inst1 != inst0 and pg.evaluate("document.querySelector('#panel-mix .ch[data-ch=lead] select').value") == inst1, f'{inst0}->{inst1}')
    on0 = J(pg, 'R.on')
    # Contagem: com o ritmo parado, um compasso de metrônomo e a gravação começa junto com o ritmo, no primeiro tempo
    clicks = pg.evaluate("(() => { const E = window.__joytune.E, c = E.click.bind(E); window.__clk = []; E.click = (t, a) => { window.__clk.push([Math.round((t - E.now) * 1000), !!a]); return c(t, a); }; })()")
    tap(pg, 16); pg.wait_for_timeout(150); counting = bool(J(pg, 'S.counting')); clk = pg.evaluate('window.__clk.splice(0)')
    beat = 60000 / J(pg, 'cfg.bpm')
    check('contagem antes de gravar: 4 cliques no andamento, o primeiro acentuado, ainda sem gravar', counting and len(clk) == 4 and clk[0][1] and not clk[1][1] and abs((clk[3][0] - clk[0][0]) - 3 * beat) < 15 and not has(pg, '#btn-rec', 'on'), clk)
    wait_js(pg, "document.querySelector('#btn-rec').classList.contains('on')", 4000)
    check('depois da contagem, o ritmo e a gravação começam juntos', J(pg, 'R.on') and has(pg, '#btn-rec', 'on'))
    pg.evaluate('window.__btn(0, 1)'); pg.wait_for_timeout(700); pg.evaluate('window.__btn(0, 0)'); tap(pg, 16); pg.wait_for_timeout(500)
    check('botão central grava e para', J(pg, 'recs.length') == 1 and J(pg, 'recs[0].size') > 2000)
    pg.evaluate("window.__joytune.toggleRhythm()") if J(pg, 'R.on') != on0 else None
    pg.evaluate("window.__joytune.cfg.countIn = false")   # o resto dos testes de gravação: sem contagem
    pg.evaluate('window.__btn(8, 1); window.__btn(9, 1)'); pg.wait_for_timeout(80); pg.evaluate('window.__btn(8, 0); window.__btn(9, 0)'); pg.wait_for_timeout(80)
    rec_on = has(pg, '#btn-rec', 'on')
    pg.evaluate('window.__btn(1, 1)'); pg.wait_for_timeout(600); pg.evaluate('window.__btn(1, 0)')
    pg.evaluate('window.__btn(9, 1); window.__btn(8, 1)'); pg.wait_for_timeout(80); pg.evaluate('window.__btn(9, 0)'); pg.wait_for_timeout(40); pg.evaluate('window.__btn(8, 0)'); pg.wait_for_timeout(500)
    check('View + Menu grava e para', rec_on and J(pg, 'recs.length') == 2)
    check('a combinação não troca instrumento nem ritmo', J(pg, 'cfg.inst') == inst1 and J(pg, 'R.on') == on0)
    pg.click('#btn-recs'); pg.wait_for_timeout(200)
    check('lista de gravações mostra 2 itens', pg.locator('#rec-list .rec-item').count() == 2)
    pg.screenshot(path=str(OUT / '03-gravacoes.png')); pg.keyboard.press('Escape'); pg.wait_for_timeout(150)

    # --- Ajustes: teste ao vivo e troca de função ---
    pg.click('#btn-settings'); pg.wait_for_timeout(200)
    pg.evaluate('window.__btn(0, 1)'); pg.wait_for_timeout(200)
    lit = has(pg, '#tk-0', 'on'); pg.evaluate('window.__btn(0, 0)')
    check('teste ao vivo acende o botão apertado', lit)
    pg.screenshot(path=str(OUT / '04-ajustes-controle.png'))
    pg.click('.snav button[data-pane=map]'); pg.wait_for_timeout(100)
    pg.get_by_role('button', name='Alterar botão de Fôlego do solo').click(); pg.wait_for_timeout(80)
    tap(pg, 4)
    mp = J(pg, 'cfg.map')
    check('alterar: Fôlego no LB, Banco 2 vai para RT', mp['airLead'] == {'t': 'b', 'i': 4} and mp['drumBank'] == {'t': 'b', 'i': 7}, mp['airLead'])
    pg.keyboard.press('Escape'); pg.wait_for_timeout(150)
    check('legenda do esquema acompanha a troca', pg.evaluate("[...document.querySelectorAll('#labels .lbl')].some(l => l.textContent.includes('LB') && l.textContent.includes('Fôlego'))"))
    pg.click('#btn-settings'); pg.click('.snav button[data-pane=map]'); pg.click('#map-reset'); pg.wait_for_timeout(80)
    check('restaurar funções padrão', J(pg, 'cfg.map.airLead.i') == 7)
    pg.click('.snav button[data-pane=sound]'); pg.wait_for_timeout(150); pg.screenshot(path=str(OUT / '05-ajustes-som.png'))
    pg.keyboard.press('Escape'); pg.wait_for_timeout(150)

    # --- Compartilhar (inclui mixer e timbres) ---
    pg.select_option('#key', '7')
    pick(pg, 'harm', 'strings'); fader(pg, 'lead', 55)
    pg.click('#btn-share'); pg.wait_for_timeout(300)
    link = pg.input_value('#share-link'); pg.screenshot(path=str(OUT / '06-compartilhar.png')); pg.keyboard.press('Escape')
    p2 = ctx.new_page(); p2.add_init_script(FAKE); p2.goto(link); p2.wait_for_timeout(800)
    c2 = p2.evaluate('window.__joytune.cfg')
    check('link reproduz tom, timbre e volume', c2['key'] == 7 and c2['harm'] == 'strings' and c2['mix']['lead']['v'] == 55, f"{c2['key']} {c2['harm']} {c2['mix']['lead']['v']}")
    p2.close()

    # --- Desconectar no meio ---
    pg.evaluate('window.__btn(7, .9); window.__btn(0, 1)'); pg.wait_for_timeout(150); pg.evaluate('window.__padOff()'); pg.wait_for_timeout(350)
    check('desconectar silencia', rms(pg, 120, 'lead') < 0.01 and not J(pg, 'S.sounding'))
    check('aviso volta ao desconectar', pg.is_visible('#gate') and 'Conecte' in txt(pg, '#gate-title') and not has(pg, '#conn-led', 'on'))

    # --- Controle fora do padrão + calibração ---
    pg.evaluate('window.__padGS()'); pg.wait_for_timeout(300)
    check('controle fora do padrão avisa', 'mapa não padrão' in txt(pg, '#toast-text'), txt(pg, '#toast-text'))
    pg.evaluate('window.__joytune.startCal()'); pg.wait_for_timeout(150)
    pg.screenshot(path=str(OUT / '07-calibrar.png'))
    RAWB = {0: 1, 1: 0, 2: 3, 3: 2, 4: 4, 5: 5, 8: 6, 9: 7, 10: 9, 11: 10, 16: 8}
    HAT = {12: -1, 13: 0.1429, 14: 0.7143, 15: -0.4286}
    steps = [('b', i) for i in range(6)] + [('t', 6), ('t', 7)] + [('b', i) for i in range(8, 17)] + [('x', 0), ('x', 1), ('x', 2), ('x', 3)]
    AX = {0: 0, 1: 1, 2: 3, 3: 4}
    for k, i in steps:
        if k == 'b' and i in RAWB: pg.evaluate(f'window.__btn({RAWB[i]}, 1)'); pg.wait_for_timeout(60); pg.evaluate(f'window.__btn({RAWB[i]}, 0)')
        elif k == 'b' and i in HAT: pg.evaluate(f'window.__axis(6, {HAT[i]})'); pg.wait_for_timeout(60); pg.evaluate('window.__axis(6, 1.2857)')
        elif k == 't': ax = 2 if i == 6 else 5; pg.evaluate(f'window.__axis({ax}, 1)'); pg.wait_for_timeout(60); pg.evaluate(f'window.__axis({ax}, -1)')
        elif k == 'x': pg.evaluate(f'window.__axis({AX[i]}, 1)'); pg.wait_for_timeout(60); pg.evaluate(f'window.__axis({AX[i]}, 0)')
        pg.wait_for_timeout(70)
    check('calibração termina', not J(pg, 'cal.active'))
    check('calibração salva para o controle', 'GameSir-T4 (Vendor: 3537 Product: 1010)' in J(pg, 'CAL'))
    pg.evaluate('window.__btn(1, 1)'); pg.wait_for_timeout(80); vp = J(pg, 'S.vpad')
    check('A físico vira A no esquema', vp['b'][0] == 1 and vp['b'][1] == 0 and has(pg, '#schem [data-k=b0]', 'on'))
    pg.evaluate('window.__btn(1, 0)')
    pg.evaluate('window.__axis(5, 1)'); pg.wait_for_timeout(60); vp = J(pg, 'S.vpad'); pg.evaluate('window.__axis(5, -1)')
    check('RT em eixo vira gatilho', vp['b'][7] > .95, vp['b'][7])
    pg.evaluate('window.__axis(6, 0.1429)'); pg.wait_for_timeout(60); vp = J(pg, 'S.vpad'); pg.evaluate('window.__axis(6, 1.2857)')
    check('D-pad em hat vira D-pad ↓', vp['b'][13] == 1 and vp['b'][12] == 0)
    pg.wait_for_timeout(120)
    pg.evaluate('window.__btn(1, 1)'); pg.wait_for_timeout(300)
    check('controle calibrado toca', J(pg, 'S.sounding'))
    pg.evaluate('window.__btn(1, 0)')

    # --- Saída: limitador próprio, nada passa de -1 dBFS ---
    wait_js(pg, '!!window.__joytune.E.masterNode')
    pg.click('#btn-play'); pg.evaluate('window.__btn(0, 1); window.__btn(7, 1)')
    out = pg.evaluate("""async () => { const a = window.__joytune.E.masterAn, b = new Float32Array(a.fftSize); let pk = 0, over = 0; const t0 = performance.now();
      while (performance.now() - t0 < 2500) { a.getFloatTimeDomainData(b); for (const x of b) { const v = Math.abs(x); if (v > pk) pk = v; if (v >= .9) over++; } await new Promise(r => setTimeout(r, 20)); } return [pk, over]; }""")
    pg.evaluate('window.__btn(0, 0); window.__btn(7, 0)'); pg.click('#btn-play')
    check('saída nunca passa de -1 dBFS, nem com ritmo e sax no fôlego máximo', out[0] <= .892 and out[0] > .1, f'pico {out[0]:.3f} ({20 * __import__("math").log10(max(out[0], 1e-9)):.2f} dBFS)')

    # --- PlayStation: layout simétrico e símbolos ---
    pg.evaluate('window.__padOff()'); pg.wait_for_timeout(200)
    pg.evaluate("window.__pad = window.__mk('DualSense Wireless Controller (STANDARD GAMEPAD Vendor: 054c Product: 0ce6)', 'standard', 17, [0,0,0,0])"); pg.wait_for_timeout(400)
    check('PlayStation: esquema simétrico', str(J(pg, 'schem.layoutId')).startswith('sym'), J(pg, 'schem.layoutId'))
    check('nomes PlayStation nas legendas', 'R2' in txt(pg, '#labels') and 'L1' in txt(pg, '#labels'))
    pg.evaluate('window.__btn(7, .8); window.__btn(1, 1); window.__axis(0, -.8); window.__btn(14, 1)'); pg.wait_for_timeout(300)
    pg.screenshot(path=str(OUT / '08-playstation.png'))
    pg.evaluate('window.__btn(7, 0); window.__btn(1, 0); window.__axis(0, 0); window.__btn(14, 0)')
    pg.wait_for_timeout(200)
    check('service worker registrado', pg.evaluate("navigator.serviceWorker.getRegistration().then(r => !!r)"))
    check('sem erros no console', not errors, '; '.join(errors[:4]))
    csp_hdr = pg.evaluate("fetch('./').then(r => r.headers.get('content-security-policy') || '')")
    check('CSP de produção ativa e nenhuma violação', "script-src 'self'" in csp_hdr and pg.evaluate('window.__csp.length') == 0, pg.evaluate('window.__csp'))
    ctx.close()

    # --- Batidas e conjuntos de acordes ---
    mc = br.new_context(viewport={'width': 1440, 'height': 900}, service_workers='block')
    pm = mc.new_page(); merr = []; pm.on('pageerror', lambda e: merr.append(str(e)))
    pm.add_init_script(FAKE); pm.goto(URL); pm.wait_for_timeout(500); pm.click('#btn-start'); pm.wait_for_timeout(300)
    pm.evaluate('window.__padOn()'); pm.wait_for_timeout(200)
    RING = "[...document.querySelectorAll('#ring .rc')].map(b => b.children[0].textContent)"
    c = pm.evaluate('window.__joytune.cfg')
    check('padrão: Dó maior, acordes simples, Pop a 100 BPM', c['key'] == 0 and c['scale'] == 'major' and c['chords'] == 'simple' and c['style'] == 'pop' and c['bpm'] == 100, f"{c['key']} {c['scale']} {c['chords']} {c['style']}")
    styles = pm.evaluate("[...document.querySelectorAll('#style option')].map(o => o.textContent)")
    check('batidas genéricas no seletor, sem músicas', styles == ['Pop', 'Rock', 'Funk', 'Reggae', 'Hip-hop', 'House', 'Lo-fi', 'Bossa', 'Electro Swing'] and not pm.query_selector('#style optgroup'), styles)
    check('acordes simples: I V vi IV em ↑ → ↓ ←, sem diminuto', pm.evaluate(RING) == ['C', 'Em', 'G', 'Dm', 'Am', 'B♭', 'F', 'Fm'], pm.evaluate(RING))
    extra = pm.evaluate("[...document.querySelectorAll('#ring .rc')].map(b => b.classList.contains('extra'))")
    check('diagonais mais apagadas que os quatro principais', extra == [False, True] * 4, extra)
    pm.select_option('#chords', 'seventh'); pm.wait_for_timeout(80)
    check('com sétima: mesma posição, sétima natural de cada função', pm.evaluate(RING) == ['Cmaj7', 'Em7', 'G7', 'Dm7', 'Am7', 'B♭7', 'Fmaj7', 'Fm7'], pm.evaluate(RING))
    pm.select_option('#chords', 'power'); pm.wait_for_timeout(80)
    check('power chords: fundamental e quinta, sem repetir fundamental', pm.evaluate(RING) == ['C5', 'E5', 'G5', 'D5', 'A5', 'B♭5', 'F5', 'A♭5'], pm.evaluate(RING))
    pm.select_option('#chords', 'simple'); pm.select_option('#key', '9'); pm.select_option('#scale', 'minor'); pm.wait_for_timeout(80)
    check('Lá menor: i ♭VI ♭III ♭VII nas direções principais', pm.evaluate(RING) == ['Am', 'Dm', 'F', 'E', 'C', 'Em', 'G', 'D'], pm.evaluate(RING))
    pm.select_option('#key', '0'); pm.select_option('#scale', 'major'); pm.wait_for_timeout(80)
    pm.evaluate('window.__axis(0, .42); window.__axis(1, -.91)'); pm.wait_for_timeout(80); a1 = pm.evaluate('window.__joytune.S.chord.name'); pm.evaluate('window.__axis(0, 0); window.__axis(1, 0)')
    pm.evaluate('window.__axis(0, .71); window.__axis(1, .71)'); pm.wait_for_timeout(80); a2 = pm.evaluate('window.__joytune.S.chord.name'); pm.evaluate('window.__axis(0, 0); window.__axis(1, 0)')
    check('setor largo: 25° fora do ↑ ainda dá C; ↘ dá Dm', a1 == 'C' and a2 == 'Dm', f'{a1} {a2}')
    pm.keyboard.press('Digit2'); pm.wait_for_timeout(60); k2 = pm.evaluate('window.__joytune.S.chord.name'); pm.keyboard.press('Digit5'); pm.wait_for_timeout(60); k5 = pm.evaluate('window.__joytune.S.chord.name')
    check('teclas 1 a 4: os principais (2 = G); 5 a 8: as diagonais (5 = Em)', k2 == 'G' and k5 == 'Em', f'{k2} {k5}')
    tp = pm.evaluate("[...document.querySelectorAll('#tp-chords .tp-chord')].map(b => b.querySelector('b').textContent + (b.classList.contains('extra') ? '*' : ''))")
    check('tela de toque: os quatro principais na primeira linha, diagonais depois', tp == ['C', 'G', 'Am', 'F', 'Em*', 'Dm*', 'B♭*', 'Fm*'], tp)
    pm.select_option('#style', 'house'); pm.wait_for_timeout(200)
    c = pm.evaluate('window.__joytune.cfg')
    check('House: 124 BPM com bateria eletrônica e baixo synth, aviso com Desfazer', c['bpm'] == 124 and c['kit'] == 'tr808' and c['bass'] == 'synth' and 'House' in txt(pm, '.toast') and 'Desfazer' in txt(pm, '.toast'), f"{c['bpm']} {c['kit']}")
    check('mixer acompanha o estilo', pm.input_value('.ch[data-ch=drums] select') == 'tr808', pm.input_value('.ch[data-ch=drums] select'))
    pm.click('.toast button'); pm.wait_for_timeout(150); c = pm.evaluate('window.__joytune.cfg')
    check('Desfazer volta ao Pop com os timbres de antes', c['style'] == 'pop' and c['bpm'] == 100 and c['kit'] == 'acoustic' and pm.input_value('#style') == 'pop', f"{c['style']} {c['kit']}")
    pm.click('#btn-play'); pm.wait_for_timeout(100)
    seen = []
    for _ in range(24): seen.append(pm.evaluate('window.__joytune.S.chord.name')); pm.wait_for_timeout(500)
    order = [x for i, x in enumerate(seen) if i == 0 or x != seen[i - 1]]
    check('Jam do Pop: C G Am F, um acorde por compasso', any(order[k:k + 4] == ['C', 'G', 'Am', 'F'] for k in range(3)), order)
    pm.click('#btn-play'); pm.wait_for_timeout(100)
    pm.select_option('#chords', 'seventh'); pm.wait_for_timeout(80)
    pm.click('#btn-share'); pm.wait_for_timeout(300); link = pm.input_value('#share-link'); pm.keyboard.press('Escape')
    p3 = mc.new_page(); p3.add_init_script(FAKE); p3.goto(link); p3.wait_for_timeout(700)
    check('link de compartilhamento leva o conjunto de acordes', p3.evaluate('window.__joytune.cfg.chords') == 'seventh' and p3.evaluate("document.querySelector('#chords').value") == 'seventh')
    p3.close()
    # Configuração de antes da 5.3 (Ré dórico): tom e estilo novos, mixer e botões preservados
    p4 = mc.new_page(); p4.add_init_script("localStorage.setItem('joytune.v4', JSON.stringify({ v: 4, key: 2, scale: 'dorian', style: 'swing', bpm: 118, inst: 'trumpet', mix: { lead: { v: 40 } } }))")
    p4.goto(URL); p4.wait_for_timeout(500); c4 = p4.evaluate('window.__joytune.cfg')
    check('configuração antiga: tom, escala e estilo novos; instrumento e mixer preservados', c4['key'] == 0 and c4['scale'] == 'major' and c4['style'] == 'pop' and c4['inst'] == 'trumpet' and c4['mix']['lead']['v'] == 40, f"{c4['key']} {c4['scale']} {c4['inst']} {c4['mix']['lead']['v']}")
    p4.close()
    pm.screenshot(path=str(OUT / '10-batidas.png'))
    check('batidas e acordes sem erros', not merr, merr[:2])
    mc.close()

    # --- Ferramentas: metrônomo, troca de acorde no tempo, batida automática e looper ---
    tc = br.new_context(viewport={'width': 1440, 'height': 900}, service_workers='block')
    tl = tc.new_page(); terr = []; tl.on('pageerror', lambda e: terr.append(str(e)))
    tl.add_init_script(FAKE); tl.goto(URL); tl.wait_for_timeout(500); tl.click('#btn-start'); tl.wait_for_timeout(300)
    tl.evaluate('window.__padOn()'); tl.wait_for_timeout(200)
    tl.evaluate("(() => { const E = window.__joytune.E, c = E.click.bind(E); window.__clk = 0; E.click = (t, a) => { window.__clk++; return c(t, a); }; })()")
    tl.click('#btn-metro'); tl.click('#btn-play'); tl.wait_for_timeout(2500); n_clk = tl.evaluate('window.__clk')
    check('metrônomo: um clique por tempo com o ritmo tocando, botão marcado', J(tl, 'cfg.metro') and attr(tl, '#btn-metro', 'aria-pressed') == 'true' and 3 <= n_clk <= 6, n_clk)
    tl.keyboard.press('KeyN'); tl.wait_for_timeout(50)
    check('tecla N desliga o metrônomo', not J(tl, 'cfg.metro') and attr(tl, '#btn-metro', 'aria-pressed') == 'false')
    if J(tl, 'cfg.jam'): tl.click('.switch-row:has(#jam)')
    tl.wait_for_timeout(100); cur = J(tl, 'S.chordSlot'); tgt = 6 if cur != 6 else 2
    tl.evaluate(f'window.__joytune.setChordSlot({tgt}, false)'); right_away = J(tl, 'S.chordSlot'); pend = J(tl, 'S.pending'); tl.wait_for_timeout(40)
    ring_next = tl.evaluate("[...document.querySelectorAll('#ring .rc')].findIndex(b => b.classList.contains('next'))")
    wait_js(tl, 'window.__joytune.S.pending === null', 1500)
    check('trocar acorde no tempo: o acorde novo espera o próximo tempo (marcado no anel) e entra nele', right_away == cur and pend == tgt and ring_next == tgt and J(tl, 'S.chordSlot') == tgt, f'{cur} {right_away} {pend} {ring_next}')
    tl.click('.switch-row:has(#quant)'); tl.evaluate('window.__joytune.setChordSlot(4, false)')
    check('sem trocar no tempo: o acorde muda na hora', J(tl, 'S.chordSlot') == 4 and not J(tl, 'cfg.quant'))
    tl.click('.switch-row:has(#quant)')
    # Batida automática: violão com o ritmo tocando, RT segurado segue o padrão do Pop
    tl.click('#play-mode [data-play=acoustic]'); wait_js(tl, 'window.__joytune.E.guitar.ready'); tl.wait_for_timeout(150)
    check('opção de batida automática aparece no violão', tl.is_visible('#opt-auto') and tl.is_checked('#auto-strum'))
    tl.evaluate("(() => { const g = window.__joytune.E.guitar, s = g.strum.bind(g); window.__st = []; g.strum = (n, d, v, w) => { window.__st.push([d, Math.round(v * 100) / 100]); return s(n, d, v, w); }; })()")
    tl.wait_for_timeout(600); idle = tl.evaluate('window.__st.length')
    tl.evaluate('window.__btn(7, 1)'); tl.wait_for_timeout(2400); tl.evaluate('window.__btn(7, 0)'); st_full = tl.evaluate('window.__st.splice(0)')
    tl.evaluate('window.__btn(7, .35)'); tl.wait_for_timeout(2400); tl.evaluate('window.__btn(7, 0)'); st_soft = tl.evaluate('window.__st.splice(0)')
    dirs = [d for d, _ in st_full]
    check('batida automática: sem RT não toca; com RT segue o padrão (para baixo e para cima) no tempo', idle == 0 and 4 <= len(st_full) <= 8 and 'down' in dirs and 'up' in dirs, f'{idle} {st_full}')
    avg = lambda xs: sum(v for _, v in xs) / max(len(xs), 1)
    check('batida automática: menos pressão no RT, batida mais leve', st_soft and avg(st_soft) < avg(st_full) - .15, f'{avg(st_soft):.2f} < {avg(st_full):.2f}')
    tl.click('.switch-row:has(#auto-strum)'); tl.evaluate("window.__st = []")
    tl.evaluate('window.__btn(7, .4)'); tl.wait_for_timeout(16); tl.evaluate('window.__btn(7, 1)'); tl.wait_for_timeout(600); tl.evaluate('window.__btn(7, 0)')
    check('batida automática desligada: RT volta a ser uma batida por puxada', len(tl.evaluate('window.__st')) == 1, tl.evaluate('window.__st'))
    tl.click('.switch-row:has(#auto-strum)')
    tl.click('#play-mode [data-play=melody]'); tl.wait_for_timeout(150)
    # Looper: grava o canal do solo em ciclos de 1 compasso, sobrepõe camadas, desfaz e limpa
    wait_js(tl, '!!window.__joytune.E.looper')
    check('looper no mixer, vazio', tl.is_visible('.ch.loop') and 'Vazio' in txt(tl, '#loop-info') and tl.is_disabled('#loop-undo'))
    tl.select_option('#loop-bars', '1'); tl.wait_for_timeout(50)
    tl.click('#loop-rec'); tl.wait_for_timeout(50)
    check('gravar loop: espera o compasso e mostra que vai gravar', J(tl, 'E.loopState.recording') and tl.inner_text('#loop-rec') == 'Cancelar', txt(tl, '#loop-info'))
    tl.evaluate('window.__btn(0, 1); window.__btn(7, .8)')
    wait_js(tl, '!window.__joytune.E.loopState.recording && window.__joytune.E.loopState.layers === 1', 7000)
    tl.evaluate('window.__btn(0, 0); window.__btn(7, 0)'); tl.wait_for_timeout(300)
    check('um ciclo depois a camada entra no loop', J(tl, 'E.loopState.layers') == 1 and '1 camada' in txt(tl, '#loop-info') and tl.is_disabled('#loop-bars') and tl.inner_text('#loop-rec') == 'Nova camada', txt(tl, '#loop-info'))
    for ch_ in ['harm', 'bass', 'drums']: tl.evaluate(f"window.__joytune.cfg.mix.{ch_}.m = true")
    tl.evaluate('window.__joytune.E.applyMix()'); tl.wait_for_timeout(300)
    loop_lvl = rms(tl, 1500); lead_lvl = rms(tl, 300, 'lead')
    check('o loop toca sozinho: sem nota no solo e com a banda muda, o master tem som', loop_lvl > .01 and lead_lvl < .003 and not J(tl, 'S.sounding'), f'{loop_lvl:.3f} {lead_lvl:.4f}')
    tl.click('#loop-rec'); tl.evaluate('window.__btn(2, 1); window.__btn(7, .8)')
    wait_js(tl, 'window.__joytune.E.loopState.layers === 2', 7000); tl.evaluate('window.__btn(2, 0); window.__btn(7, 0)')
    check('nova camada se soma à primeira', J(tl, 'E.loopState.layers') == 2 and '2 camadas' in txt(tl, '#loop-info'))
    tl.click('#loop-undo'); tl.wait_for_timeout(150)
    check('Desfazer tira a última camada', J(tl, 'E.loopState.layers') == 1)
    tl.click('#btn-play'); tl.wait_for_timeout(300)
    stopped = tl.evaluate("async () => { const E = window.__joytune.E; let p = 0; for (let i = 0; i < 30; i++) { p = Math.max(p, E.levelLoop()); await new Promise(r => setTimeout(r, 20)); } return p; }")
    check('parar o ritmo para o loop junto (sem perder as camadas)', J(tl, 'E.loopState.paused') and J(tl, 'E.loopState.layers') == 1 and stopped < .001, f"{J(tl, 'E.loopState')} {stopped:.4f}")
    tl.click('#btn-play'); tl.wait_for_timeout(600)
    check('ritmo de volta: o loop volta alinhado ao primeiro tempo', not J(tl, 'E.loopState.paused') and rms(tl, 1500) > .01 and abs(J(tl, 'E.loopState.origin') / J(tl, 'E.ctx.sampleRate') - J(tl, 'R.barStart')) < .01)
    tl.click('#bpm-up')
    tl.wait_for_timeout(200)
    check('mudar o andamento apaga o loop e avisa', J(tl, 'E.loopState.layers') == 0 and 'andamento' in txt(tl, '#toast-text'), txt(tl, '#toast-text'))
    tl.keyboard.press('KeyO'); tl.wait_for_timeout(80)
    check('tecla O grava loop', J(tl, 'E.loopState.recording')); tl.click('#loop-clear'); tl.wait_for_timeout(100)
    check('Limpar zera o looper', J(tl, 'E.loopState.layers') == 0 and not J(tl, 'E.loopState.recording'))
    check('ferramentas sem erros', not terr, terr[:2])
    tc.close()

    # --- Guitarra e violão: batida nos gatilhos, dedilhado nos botões, forma no braço ---
    gc = br.new_context(viewport={'width': 1440, 'height': 900}, service_workers='block')
    gp = gc.new_page(); gerr = []; gp.on('pageerror', lambda e: gerr.append(str(e)))
    gp.add_init_script(FAKE); gp.goto(URL); gp.wait_for_timeout(500); gp.click('#btn-start'); gp.wait_for_timeout(300)
    gp.evaluate('window.__padOn()'); gp.wait_for_timeout(200)
    gp.select_option('#key', '2'); gp.select_option('#scale', 'dorian'); gp.select_option('#chords', 'seventh'); gp.wait_for_timeout(80)   # Ré dórico com sétima: Dm7 no ↑
    gp.click('#play-mode [data-play=guitar]'); wait_js(gp, 'window.__joytune.E.guitar.ready'); gp.wait_for_timeout(200)
    labels = gp.inner_text('#labels')
    check('cabeçalho troca para Guitarra: mixer, timbre e legendas acompanham',
          J(gp, 'cfg.play') == 'guitar' and attr(gp, '#play-mode [data-play=guitar]', 'aria-pressed') == 'true'
          and txt(gp, '#panel-mix .ch[data-ch=lead] .ch-name') == 'Guitarra' and gp.evaluate("document.querySelector('#panel-mix .ch[data-ch=lead] select').value") == 'clean'
          and 'Batida ↓' in labels and 'Batida ↑' in labels and 'Cordas' in labels, labels.replace('\n', ' ')[:120])
    check('cordas físicas carregadas (AudioWorklet) com a CSP de produção', J(gp, 'E.guitar.ready') and gp.evaluate('window.__csp.length') == 0, gp.evaluate('window.__csp'))
    gp.evaluate("(() => { const g = window.__joytune.E.guitar, p = g.pluck.bind(g); window.__plk = []; g.pluck = (s, m, v, w) => { window.__plk.push([s, m, Math.round(v * 100) / 100]); p(s, m, v, w); }; })()")
    PULL = "async ([i, vals, ms]) => { for (const v of vals) { window.__btn(i, v); await new Promise(r => setTimeout(r, ms)); } }"
    plk = lambda: gp.evaluate('window.__plk.splice(0)')
    check('forma de Dm7 no braço: xx0211', gp.is_visible('#shape') and txt(gp, '#shape-text') == 'xx0211', txt(gp, '#shape-text'))
    gp.evaluate(PULL, [7, [.15, .35, .6, .9, 1], 6]); lvl = rms(gp, 300, 'lead'); st = J(gp, 'S.strum'); pk = plk()
    check('RT rápido: batida para baixo forte, do grave ao agudo, só nas cordas da forma', st['dir'] == 'down' and st['vel'] >= .8 and [x[0] for x in pk] == [2, 3, 4, 5] and [x[1] for x in pk] == [50, 57, 60, 65], f"{st['vel']:.2f} {pk}")
    check('a batida soa no canal da guitarra', lvl > .01, f'{lvl:.3f}')
    gp.evaluate(PULL, [7, [0], 5]); gp.wait_for_timeout(60)
    gp.evaluate(PULL, [7, [i / 20 for i in range(1, 21)], 14]); slow = J(gp, 'S.strum.vel'); plk()
    check('RT devagar: batida mais fraca', slow < .6 and slow < st['vel'], f'{slow:.2f}')
    gp.evaluate(PULL, [7, [0], 5]); gp.evaluate(PULL, [6, [.3, .7, 1], 6]); up = J(gp, 'S.strum'); pk = plk(); gp.evaluate(PULL, [6, [0], 5])
    check('LT: batida para cima, do agudo para o grave', up['dir'] == 'up' and [x[0] for x in pk] == [5, 4, 3, 2], pk)
    tap(gp, 0); a = plk(); tap(gp, 3); y = plk()
    check('dedilhado: A toca o bordão (Ré), Y a 1ª corda (Fá)', a and a[0][:2] == [2, 50] and y and y[0][:2] == [5, 65], f'{a} {y}')
    bn = gp.evaluate("[...document.querySelectorAll('#btn-notes .bn-note')].map(e => e.textContent)")
    check('Cordas nos botões mostra a nota de cada corda', txt(gp, '#cap-btns') == 'Cordas nos botões' and bn == ['D3', 'A3', 'C4', 'F4'], bn)
    gp.evaluate("document.querySelectorAll('#ring .rc')[4].click()"); gp.wait_for_timeout(120)
    check('trocar de acorde troca a forma: Fmaj7 xx3210', J(gp, 'S.chord.name') == 'Fmaj7' and txt(gp, '#shape-text') == 'xx3210', txt(gp, '#shape-text'))
    gp.evaluate('window.__btn(5, 1)'); gp.wait_for_timeout(120); hi = txt(gp, '#shape-text'); gp.evaluate('window.__btn(5, 0)'); gp.wait_for_timeout(120)
    check('RB segura a forma aguda (Fmaj7 na casa 8)', hi == 'x8(10)9(10)8' and txt(gp, '#shape-text') == 'xx3210', hi)
    gp.evaluate('window.__axis(3, 1)'); gp.wait_for_timeout(120); mu = J(gp, 'E.guitar.mute'); gp.evaluate('window.__axis(3, 0)'); gp.wait_for_timeout(120)
    check('stick direito para baixo abafa com a mão', mu > .9 and J(gp, 'E.guitar.mute') < .05, f'{mu}')
    gp.evaluate(PULL, [7, [.4, .8, 1], 6]); gp.wait_for_timeout(150); tap(gp, 11); gp.wait_for_timeout(300); gp.evaluate(PULL, [7, [0], 5])
    after = rms(gp, 200, 'lead')
    check('R3 abafa todas as cordas', after < .004, f'{after:.4f}')
    tap(gp, 9); gp.wait_for_timeout(150)
    check('Menu troca o timbre da guitarra e o mixer acompanha', J(gp, 'cfg.guitar') == 'drive' and gp.evaluate("document.querySelector('#panel-mix .ch[data-ch=lead] select').value") == 'drive')
    # Ajustes da guitarra: capotraste, afinação, amplificador e pedais
    gp.click('#shape-set'); gp.wait_for_timeout(200)
    check('Ajustes da guitarra abre a aba Guitarra', gp.is_visible('#dlg-settings .spane[data-pane=guitar]'))
    gp.select_option('#g-capo', '2'); gp.wait_for_timeout(120)
    check('capotraste na casa 2: Fmaj7 com a forma de Ré♯maj7 duas casas acima, avisado no painel', txt(gp, '#shape-text') != 'xx3210' and 'Capo na casa 2' in txt(gp, '#shape-sub') and J(gp, 'S.chord.name') == 'Fmaj7', f"{txt(gp, '#shape-text')} | {txt(gp, '#shape-sub')}")
    gp.select_option('#g-capo', '0'); gp.select_option('#g-tuning', 'dropd'); gp.wait_for_timeout(120)
    check('afinação Drop D aparece no painel', 'Drop D' in txt(gp, '#shape-sub'), txt(gp, '#shape-sub'))
    gp.select_option('#g-tuning', 'standard')
    for sel, v in [('#g-chorus', 60), ('#g-trem', 40), ('#g-treble', 6), ('#g-strum', 90)]:
        gp.evaluate(f"(() => {{ const r = document.querySelector('{sel}'); r.value = '{v}'; r.dispatchEvent(new Event('input')); }})()")
    gp.wait_for_timeout(300)
    amp = gp.evaluate("(() => { const g = window.__joytune.E.guitar; return { wet: g.chWet.gain.value, trem: g.tremDepth.gain.value, hi: g.eqHi.gain.value, strum: g.amp.strum }; })()")
    check('chorus, trêmolo, agudos e velocidade da batida chegam no som', amp['wet'] > .3 and amp['trem'] > .1 and amp['hi'] > 5 and amp['strum'] == 90 and txt(gp, '#go-chorus') == '60%' and txt(gp, '#go-strum') == 'Rápida', amp)
    gp.click('#g-reset'); gp.wait_for_timeout(200)
    check('Restaurar padrão zera a guitarra', J(gp, 'cfg.gtr.chorus') == 0 and J(gp, 'cfg.gtr.capo') == 0 and gp.evaluate('window.__joytune.E.guitar.chWet.gain.value') < .05)
    gp.keyboard.press('Escape'); gp.wait_for_timeout(150)
    gp.click('#play-mode [data-play=acoustic]'); gp.wait_for_timeout(200)
    gp.evaluate(PULL, [7, [.4, .8, 1], 6]); lv2 = rms(gp, 300, 'lead'); gp.evaluate(PULL, [7, [0], 5]); plk()
    check('Violão: mixer mostra Nylon e a batida soa', txt(gp, '#panel-mix .ch[data-ch=lead] .ch-name') == 'Violão' and gp.evaluate("document.querySelector('#panel-mix .ch[data-ch=lead] select').value") == 'nylon' and lv2 > .01, f'{lv2:.3f}')
    gp.click('#btn-settings'); gp.click('.snav [data-pane=map]'); gp.wait_for_timeout(150)
    check('Ajustes > Botões usa os nomes do violão', 'Batida para baixo' in gp.inner_text('#map-list') and 'Bordão' in gp.inner_text('#map-list'))
    gp.keyboard.press('Escape'); gp.wait_for_timeout(100)
    gp.click('#btn-share'); gp.wait_for_timeout(300); glink = gp.input_value('#share-link'); gp.keyboard.press('Escape')
    g3 = gc.new_page(); g3.add_init_script(FAKE); g3.goto(glink); g3.wait_for_timeout(700)
    check('link de compartilhamento leva o modo Violão', g3.evaluate('window.__joytune.cfg.play') == 'acoustic' and attr(g3, '#play-mode [data-play=acoustic]', 'aria-pressed') == 'true')
    g3.close()
    gp.screenshot(path=str(OUT / '11-violao.png'))
    gp.click('#play-mode [data-play=melody]'); gp.wait_for_timeout(200)
    check('voltar para Melodia restaura solo, fôlego e notas', txt(gp, '#panel-mix .ch[data-ch=lead] .ch-name') == 'Solo' and txt(gp, '#cap-air') == 'Fôlego' and gp.is_hidden('#shape') and 'Fôlego' in gp.inner_text('#labels'))
    check('guitarra e violão sem erros', not gerr, gerr[:2])
    gc.close()

    # --- Violão na tela: passar o dedo pelas cordas ---
    vc = br.new_context(viewport={'width': 390, 'height': 844}, has_touch=True, is_mobile=True, service_workers='block')
    vp_ = vc.new_page(); verr = []; vp_.on('pageerror', lambda e: verr.append(str(e)))
    vp_.goto(URL); vp_.wait_for_timeout(500); vp_.click('#btn-start'); vp_.wait_for_timeout(300)
    vp_.click('#play-mode [data-play=acoustic]'); vp_.click('#btn-touch'); wait_js(vp_, 'window.__joytune.E.guitar.ready'); vp_.wait_for_timeout(200)
    vp_.evaluate("(() => { const g = window.__joytune.E.guitar, p = g.pluck.bind(g); window.__plk = []; g.pluck = (s, m, v, w) => { window.__plk.push(s); p(s, m, v, w); }; })()")
    box = vp_.evaluate("(() => { const r = document.querySelector('#tp-strings').getBoundingClientRect(); return [r.left, r.top, r.width, r.height]; })()")
    cx = box[0] + box[2] / 2
    vp_.mouse.move(cx, box[1] + 3); vp_.mouse.down(); vp_.mouse.move(cx, box[1] + box[3] - 3, steps=14); vp_.mouse.up(); vp_.wait_for_timeout(80)
    down = vp_.evaluate('window.__plk.splice(0)')
    vp_.mouse.move(cx, box[1] + box[3] - 3); vp_.mouse.down(); vp_.mouse.move(cx, box[1] + 3, steps=14); vp_.mouse.up(); vp_.wait_for_timeout(80)
    upw = vp_.evaluate('window.__plk.splice(0)')
    on = vp_.evaluate("[...document.querySelectorAll('.tp-str')].map((l, i) => l.classList.contains('off') ? -1 : i).filter(i => i >= 0)")
    check('tela: passar o dedo para baixo toca cada corda da forma, do grave ao agudo', down[1:] == on or down == on, f'{down} {on}')
    check('tela: para cima toca do agudo ao grave', upw[1:] == on[::-1] or upw == on[::-1], f'{upw} {on}')
    vp_.mouse.click(cx, box[1] + box[3] * 3.5 / 6); vp_.wait_for_timeout(80)
    check('tela: tocar numa corda soa só ela', vp_.evaluate('window.__plk.splice(0)') == [3])
    vp_.screenshot(path=str(OUT / '12-violao-tela.png'))
    check('violão na tela sem erros', not verr, verr[:2])
    vc.close()

    # --- Controle na tela (celular sem controle) ---
    IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1'
    ANDROID = 'Mozilla/5.0 (Linux; Android 15; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36'
    for ua, word in ((IPHONE, 'Ajustes > Bluetooth'), (ANDROID, 'Configurações > Bluetooth')):
        uc = br.new_context(viewport={'width': 390, 'height': 844}, user_agent=ua, has_touch=True, is_mobile=True, service_workers='block')
        up = uc.new_page(); up.add_init_script(FAKE); up.goto(URL); up.wait_for_timeout(400); up.click('#btn-start'); up.wait_for_timeout(300)
        check(f"{'iPhone' if ua == IPHONE else 'Android'}: instrução de parear no lugar certo e opção de tocar na tela", word in txt(up, '#gate-text') and up.is_visible('#btn-touch'), txt(up, '#gate-text')[:60])
        uc.close()
    tc = br.new_context(viewport={'width': 390, 'height': 844}, has_touch=True, is_mobile=True, service_workers='block')
    tp = tc.new_page(); terr = []; tp.on('pageerror', lambda e: terr.append(str(e)))
    tp.add_init_script(FAKE); tp.goto(URL); tp.wait_for_timeout(400); tp.click('#btn-start'); tp.wait_for_timeout(300)
    tp.click('#btn-touch'); tp.wait_for_timeout(200)
    check('tocar na tela: superfície aparece e a barra diz Tela', tp.is_visible('#touch') and txt(tp, '#conn-name') == 'Tela' and tp.locator('.tp-note').count() == 4)
    pad = tp.locator('.tp-note').nth(0); bb = pad.bounding_box()
    tp.mouse.move(bb['x'] + bb['width'] / 2, bb['y'] + bb['height'] * .85); tp.mouse.down(); tp.wait_for_timeout(300)
    low = tp.evaluate('window.__joytune.S.air'); lv = rms(tp, 150, 'lead')
    check('segurar uma nota na tela toca', tp.evaluate('window.__joytune.S.sounding') and lv > .02, f'{lv:.3f}')
    tp.mouse.move(bb['x'] + bb['width'] / 2, bb['y'] + bb['height'] * .1, steps=4); tp.wait_for_timeout(200)
    high = tp.evaluate('window.__joytune.S.air')
    check('dedo mais perto do topo = mais fôlego', high > low + .2, f'{low:.2f} -> {high:.2f}')
    tp.mouse.move(bb['x'] + bb['width'] * .95, bb['y'] + bb['height'] * .1, steps=4); tp.wait_for_timeout(150)
    check('arrastar para o lado curva a nota', tp.evaluate('window.__joytune.S.bend') > 50, tp.evaluate('window.__joytune.S.bend'))
    tp.screenshot(path=str(OUT / '11-tela-tocando.png'), full_page=True)
    tp.mouse.up(); tp.wait_for_timeout(250)
    check('soltar o dedo encerra a nota', not tp.evaluate('window.__joytune.S.sounding'))
    tp.locator('.tp-chord').nth(1).click(); tp.wait_for_timeout(100)
    check('tocar num acorde da tela troca o acorde (os principais primeiro: o 2º é o V)', tp.evaluate('window.__joytune.S.chord.roman') == 'V' and has(tp, '.tp-chord:nth-child(2)', 'on'))
    tp.locator('.tp-drum').nth(0).click(); tp.wait_for_timeout(120)
    check('bateria na tela', txt(tp, '#param-val') == 'Bumbo')
    tp.reload(); tp.wait_for_timeout(500)
    check('modo tela fica lembrado ao abrir de novo', tp.is_visible('#touch') and tp.evaluate("document.querySelector('#mode-touch').getAttribute('aria-pressed')") == 'true')
    check('controle na tela sem erros', not terr, terr[:2])
    tc.close()

    # --- Instalar e abrir rápido ---
    ic = br.new_context(viewport={'width': 1280, 'height': 800}, service_workers='block')
    ip = ic.new_page(); ip.goto(URL); ip.wait_for_timeout(500)
    man = ip.evaluate("fetch('manifest.webmanifest').then(r => r.json())")
    check('manifesto: orientação livre, id e capturas de tela', man['orientation'] == 'any' and man['id'] == './' and len(man['screenshots']) == 2)
    mods = ip.evaluate("[...document.querySelectorAll('link[rel=modulepreload]')].length")
    check('módulos carregados em paralelo (modulepreload)', mods >= 18, mods)
    ip.evaluate("(() => { const e = new Event('beforeinstallprompt'); e.prompt = () => { window.__prompted = true; }; e.userChoice = Promise.resolve({ outcome: 'accepted' }); window.dispatchEvent(e); })()")
    ip.wait_for_timeout(100)
    vis = ip.is_visible('#btn-install'); ip.click('#btn-install'); ip.wait_for_timeout(100)
    check('botão Instalar aparece quando o navegador oferece e abre o pedido', vis and ip.evaluate('window.__prompted === true'))
    ip.click('#btn-settings'); ip.click('.snav button[data-pane=app]'); ip.wait_for_timeout(100)
    check('Ajustes > App explica instalação, modo offline e controle no celular', 'barra de endereço' in txt(ip, '#install-status') and 'Bluetooth' in ip.inner_text('.spane[data-pane=app]'))
    ic.close()

    # --- Sensibilidade dos gatilhos ---
    gc = br.new_context(viewport={'width': 1280, 'height': 800}, service_workers='block')
    gp_ = gc.new_page(); gerr = []; gp_.on('pageerror', lambda e: gerr.append(str(e)))
    gp_.add_init_script(FAKE); gp_.goto(URL); gp_.wait_for_timeout(400); gp_.click('#btn-start'); gp_.wait_for_timeout(300)
    gp_.evaluate('window.__padOn()'); gp_.wait_for_timeout(200)
    gp_.click('#btn-settings'); gp_.wait_for_timeout(150)
    check('antes de apertar: pede para apertar o gatilho devagar', 'devagar' in txt(gp_, '#trig-kind'))
    gp_.evaluate('window.__btn(7, .5)'); gp_.wait_for_timeout(150)
    check('gatilho com valor intermediário: detectado como analógico', 'analógicos' in txt(gp_, '#trig-kind') and gp_.is_visible('#r-tsens'))
    o_norm = gp_.evaluate("parseFloat(document.querySelector('#tt-o1').style.width)")
    gp_.fill('#r-tsens', '100'); gp_.dispatch_event('#r-tsens', 'input'); gp_.wait_for_timeout(120)
    o_sens = gp_.evaluate("parseFloat(document.querySelector('#tt-o1').style.width)")
    check('mais sensibilidade: a mesma pressão dá mais fôlego (medidor ao vivo)', o_sens > o_norm + 15 and 'leve' in txt(gp_, '#o-tsens'), f'{o_norm} -> {o_sens}')
    gp_.keyboard.press('Escape'); gp_.wait_for_timeout(100)
    gp_.evaluate('window.__btn(0, 1)'); gp_.wait_for_timeout(150); rt_sens = gp_.evaluate('window.__joytune.S.rt'); gp_.evaluate('window.__btn(0, 0)')
    check('a sensibilidade vale no som, não só no medidor', abs(rt_sens - o_sens / 100) < .03, f'{rt_sens:.2f}')
    gp_.click('#btn-settings'); gp_.wait_for_timeout(100)
    gp_.fill('#r-tdz', '20'); gp_.dispatch_event('#r-tdz', 'input'); gp_.evaluate('window.__btn(7, .15)'); gp_.wait_for_timeout(120)
    check('zona morta: pressão leve não sopra', gp_.evaluate("parseFloat(document.querySelector('#tt-o1').style.width)") == 0 and gp_.evaluate("parseFloat(document.querySelector('#tt-r1').style.width)") == 15)
    gp_.click('#trig-reset'); gp_.wait_for_timeout(100)
    check('restaurar gatilhos volta ao padrão', gp_.evaluate('window.__joytune.cfg.trig') == {'sens': 50, 'dz': 3, 'max': 100, 'digital': 85})
    gp_.keyboard.press('Escape'); gp_.evaluate('window.__btn(7, 0)'); gp_.wait_for_timeout(100)
    # Controle com gatilho digital (Pro Controller: ZL/ZR só 0 ou 1)
    gp_.evaluate("window.__pad = window.__mk('Pro Controller (STANDARD GAMEPAD Vendor: 057e Product: 2009)', 'standard', 17, [0,0,0,0])"); gp_.wait_for_timeout(300)
    for _ in range(2): gp_.evaluate('window.__btn(7, 1)'); gp_.wait_for_timeout(60); gp_.evaluate('window.__btn(7, 0)'); gp_.wait_for_timeout(60)
    gp_.click('#btn-settings'); gp_.wait_for_timeout(150)
    check('gatilho que só dá 0 ou 1: detectado como digital', 'digitais' in txt(gp_, '#trig-kind') and gp_.is_visible('#r-tdig') and not gp_.is_visible('#r-tsens'), txt(gp_, '#trig-kind')[:50])
    check('nomes do Nintendo nos medidores (ZR)', txt(gp_, '#tt-l1') == 'ZR')
    gp_.fill('#r-tdig', '60'); gp_.dispatch_event('#r-tdig', 'input'); gp_.keyboard.press('Escape'); gp_.wait_for_timeout(100)
    gp_.evaluate('window.__btn(7, 1); window.__btn(1, 1)'); gp_.wait_for_timeout(150)
    check('gatilho digital apertado = fôlego escolhido (60%)', abs(gp_.evaluate('window.__joytune.S.rt') - .6) < .01, gp_.evaluate('window.__joytune.S.rt'))
    gp_.evaluate('window.__btn(7, 0); window.__btn(1, 0)')
    gp_.click('#btn-settings'); gp_.wait_for_timeout(150); gp_.screenshot(path=str(OUT / '12-gatilhos.png'))
    check('gatilhos sem erros', not gerr, gerr[:2])
    gc.close()

    # --- Teclado, sem controle ---
    kc = br.new_context(viewport={'width': 1280, 'height': 800}, service_workers='block')
    pk = kc.new_page(); pk.add_init_script(FAKE); pk.goto(URL); pk.wait_for_timeout(500); pk.click('#btn-start'); pk.wait_for_timeout(300)
    pk.keyboard.down('KeyJ'); pk.keyboard.down('Space'); pk.wait_for_timeout(300)
    check('teclado toca sem controle', pk.evaluate('window.__joytune.S.sounding') and 'Teclado' in pk.inner_text('#conn-name'))
    pk.keyboard.up('KeyJ'); pk.keyboard.up('Space'); kc.close()

    # --- Responsividade ---
    SIZES = [('monitor grande', 2560, 1440, False), ('desktop', 1440, 900, False), ('notebook', 1280, 720, False), ('tablet deitado', 1024, 768, True), ('tablet em pé', 768, 1024, True), ('celular', 390, 844, True), ('celular pequeno', 360, 740, True), ('celular deitado', 844, 390, True)]
    for name, w, h, touch in SIZES:
        rc = br.new_context(viewport={'width': w, 'height': h}, has_touch=touch, is_mobile=touch and w < 600, color_scheme='dark' if 'deitado' in name else 'light', service_workers='block')
        rp = rc.new_page(); errs = []; rp.on('pageerror', lambda e: errs.append(str(e)))
        rp.add_init_script(FAKE); rp.goto(URL); rp.wait_for_timeout(500); rp.click('#btn-start'); rp.wait_for_timeout(300)
        rp.evaluate('window.__padOn(); window.__btn(7, .7); window.__btn(0, 1); window.__axis(2, .6); window.__btn(13, 1)'); rp.wait_for_timeout(500)
        ov = rp.evaluate('document.documentElement.scrollWidth - document.documentElement.clientWidth')
        vis = all(rp.is_visible(s) for s in ('#schem', '#btn-play', '#btn-rec', '#bpm', '#style', '#btn-settings', '#conn', '#now-note', '#chord'))
        box = rp.evaluate("(() => { const r = document.querySelector('#schem').getBoundingClientRect(); return [r.width, r.height]; })()")
        bar_h = rp.evaluate("document.querySelector('.bar').getBoundingClientRect().height")
        if w >= 1100: check(f'{name} {w}x{h}: barra superior com altura normal', bar_h <= 60, f'{bar_h:.0f}px')
        small = []
        if touch:
            for s in ('#btn-play', '#btn-rec', '#btn-settings', '#bpm-up'):
                r = rp.evaluate(f"(() => {{ const r = document.querySelector('{s}').getBoundingClientRect(); return Math.min(r.width, r.height); }})()")
                if r < 36: small.append(f'{s}:{r:.0f}')
        check(f'{name} {w}x{h}: sem rolagem lateral, essenciais visíveis, alvos de toque', ov <= 0 and vis and box[0] > 200 and not small and not errs, f'ov={ov} vis={vis} esquema={box[0]:.0f}x{box[1]:.0f} {small} {errs[:2]}')
        rp.screenshot(path=str(OUT / f'09-{w}x{h}.png'), full_page=w < 1100 and h > w)
        if w < 600:
            rp.click('#tab-mix'); rp.wait_for_timeout(200)
            ok = rp.is_visible('#panel-mix .ch[data-ch=lead] .fader') and not rp.is_visible('#chord')
            rp.click('#tab-fn'); rp.wait_for_timeout(150)
            ok = ok and rp.is_visible('#panel-fn') and 'Fôlego' in rp.inner_text('#panel-fn')
            check(f'{name}: seções Harmonia, Mixer e Funções alternam', ok)
            rp.click('#tab-mix'); rp.wait_for_timeout(150); rp.screenshot(path=str(OUT / f'09-{w}x{h}-mixer.png'), full_page=True)
        rc.close()

    # --- Mistura de versões: o service worker antigo serve o HTML novo com o CSS antigo do cache ---
    # O layout da página não pode depender de uma regra nova do CSS (foi o que esticou a barra na 5.1.0).
    sc = br.new_context(viewport={'width': 2510, 'height': 1353}, service_workers='block')
    sp = sc.new_page()
    def old_css(route):
        r = route.fetch(); css = r.text()
        route.fulfill(response=r, body='\n'.join(l for l in css.split('\n') if not l.startswith('.sprite')))
    sp.route('**/css/app.css', old_css)
    sp.goto(URL); sp.wait_for_timeout(500)
    bh = sp.evaluate("document.querySelector('.bar').getBoundingClientRect().height")
    check('layout aguenta HTML novo com CSS de versão anterior', bh <= 60 and sp.evaluate("document.querySelector('main').getBoundingClientRect().top") <= 60, f'barra {bh:.0f}px')
    sc.close()

    # --- Atualização: versão nova esperando aparece como botão fixo na barra, a cada abertura ---
    import shutil, tempfile
    tmp = Path(tempfile.mkdtemp()) / 'public'; shutil.copytree(ROOT, tmp)
    up_port = PORT + 1
    up_srv = subprocess.Popen([sys.executable, str(HERE / 'serve.py'), str(up_port)], env={**os.environ, 'JOYTUNE_ROOT': str(tmp)}, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    time.sleep(0.6)
    try:
        uc = br.new_context(viewport={'width': 1440, 'height': 900})
        u1 = uc.new_page(); u1.goto(f'http://localhost:{up_port}/'); u1.wait_for_timeout(2000); u1.reload(); u1.wait_for_timeout(800)
        check('atualização: sem versão nova, sem botão', u1.evaluate('!!navigator.serviceWorker.controller') and not u1.is_visible('#btn-update'))
        (tmp / 'sw.js').write_text((tmp / 'sw.js').read_text(encoding='utf-8') + '\n// versão de teste\n', encoding='utf-8')
        u1.evaluate("navigator.serviceWorker.getRegistration().then(r => r.update())")
        WAITING = "() => new Promise(ok => { const t0 = Date.now(), f = async () => { const r = await navigator.serviceWorker.getRegistration(); if (r && r.waiting || Date.now() - t0 > 10000) ok(!!(r && r.waiting)); else setTimeout(f, 100); }; f(); })"
        check('atualização: versão nova baixada fica esperando', u1.evaluate(WAITING))
        u1.wait_for_timeout(300)
        check('atualização: versão nova mostra o botão Atualizar na barra', u1.is_visible('#btn-update') and 'Nova versão' in txt(u1, '#toast-text'))
        u2 = uc.new_page(); u2.goto(f'http://localhost:{up_port}/'); u2.wait_for_timeout(1200)
        check('atualização: botão continua em toda abertura até atualizar', u2.is_visible('#btn-update'))
        u2.evaluate('window.__antes = true'); u2.click('#btn-update')
        reloaded = wait_js(u2, "!window.__antes && document.readyState === 'complete' && !!window.__joytune", 7000)
        if not reloaded:
            # O Chromium às vezes segura a troca enquanto a versão antiga atende a aba: o app avisa, e ela entra ao reabrir
            check('atualização presa: o app avisa que a versão nova entra ao reabrir', 'fechar e abrir' in txt(u2, '#toast-text'), txt(u2, '#toast-text'))
            u1.close(); u2.close(); u2 = uc.new_page(); u2.goto(f'http://localhost:{up_port}/'); u2.wait_for_timeout(1500)
        u2.wait_for_timeout(800)
        st2 = u2.evaluate("navigator.serviceWorker.getRegistration().then(r => ({ waiting: !!r.waiting, installing: !!r.installing, ctl: !!navigator.serviceWorker.controller }))")
        check('atualização: botão aplica a versão nova', not u2.is_visible('#btn-update') and not st2['waiting'] and st2['ctl'], f"{st2} botão={u2.is_visible('#btn-update')}")
        uc.close()
    finally:
        up_srv.terminate(); shutil.rmtree(tmp.parent, ignore_errors=True)

    # --- Offline: depois da primeira visita, abre sem rede ---
    oc = br.new_context(viewport={'width': 1280, 'height': 800})
    po = oc.new_page(); po.goto(URL); po.wait_for_timeout(2500)
    po.evaluate("navigator.serviceWorker.ready.then(() => true)")
    oc.set_offline(True); po.reload(); po.wait_for_timeout(1500)
    check('abre offline depois da primeira visita', po.is_visible('#btn-start') and po.evaluate('!!window.__joytune'))
    po.click('#btn-start'); po.wait_for_timeout(300); po.click('#play-mode [data-play=acoustic]')
    wait_js(po, 'window.__joytune.E.guitar.ready')
    check('violão funciona offline (as cordas vêm do cache)', po.evaluate('window.__joytune.E.guitar.ready'))
    oc.close(); br.close()
finally:
    srv.terminate()

failed = [r for r in results if not r[1]]
print(f'\n{len(results) - len(failed)}/{len(results)} passaram')
sys.exit(1 if failed else 0)
