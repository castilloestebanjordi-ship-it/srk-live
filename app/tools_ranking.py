"""Reconstruye el ranking de ritmo de Cataluña a partir de los PDF (pdftotext -layout).
Modelo por evento: mejor_vuelta(piloto, sesión) = sesión + piloto + kart  (ridge suave).
Después enlaza los eventos: pct(piloto, evento) = base_evento + nivel_piloto, ponderado por antigüedad.
"""
import re, json, unicodedata, glob, os, sys
from datetime import date
import numpy as np

TXT = os.path.join(os.path.dirname(__file__), 'txt')
HDR = re.compile(r'^\s*(\S.*?)\s{2,}(\d\d)/(\d\d)/(\d{4}) - \d\d:\d\d\s*$')
TIME = re.compile(r'(?<![\d.:])(?:(\d):)?(\d{2})\.(\d{3})(?![\d])')

def norm(s):
    s = unicodedata.normalize('NFKD', s).encode('ascii', 'ignore').decode().upper()
    s = re.sub(r'[^A-Z ]', ' ', s)
    return re.sub(r'\s+', ' ', s).strip()

ALIAS = {'ERIC GARCIA': 'ERIC GARCIA SANCHEZ', 'NOE TORELLO': 'NOE TORELLO MOREL', 'IAN REVERTE': 'IAN REVERTE BARCELO', 'LLAN SZEKELY': 'ILAN SZEKELY'}

def key(name):
    n = norm(name)
    n = ALIAS.get(n, n)
    t = n.split()
    return ' '.join(t[:2]) if len(t) >= 2 else n

def parse(fn, event, skip=()):
    out, sess, col = [], None, None
    for line in open(fn, encoding='utf-8', errors='ignore'):
        line = line.rstrip('\n')
        m = HDR.match(line)
        if m and 'Apex' not in line and 'Página' not in line:
            sess = m.group(1).strip(); col = None
            if any(s in sess.upper() for s in skip): sess = None
            continue
        if sess is None: continue
        if 'Mejor vuelta' in line and 'Piloto' in line:
            col = line.index('Mejor vuelta') + 6; continue
        r = re.match(r'^\s*(\d+)\s+(\d+)\s+([A-ZÀ-ÚÑÇ][A-ZÀ-ÚÑÇa-zà-úñç\'\-. ]+?)\s{1,}(?=\d)', line)
        if not r or col is None: continue
        best = None; dist = 1e9
        for t in TIME.finditer(line):
            v = (int(t.group(1) or 0) * 60) + int(t.group(2)) + int(t.group(3)) / 1000
            if not 40 <= v <= 100: continue
            d = abs((t.start() + t.end()) / 2 - col)
            if d < dist: dist, best = d, v
        if best is None or dist > 25: continue
        out.append(dict(event=event, session=sess, pos=int(r.group(1)), kart=int(r.group(2)),
                        name=r.group(3).strip(), key=key(r.group(3)), best=best))
    return out

def load():
    rows = []
    for f in sorted(glob.glob(os.path.join(TXT, 'Q*-G*.txt')) + glob.glob(os.path.join(TXT, 'FINAL[A-Z]*.txt'))):
        rows += parse(f, 'vic_skc_abril')
    rows += parse(os.path.join(TXT, 'Resultados1_merged.txt'), 'vic_corto_sept', skip=('PARIENTES',))
    for f in ['Race_1_Grupos_de_1_a_6.txt', 'RACE_2_GRUPOS.txt', 'Finales_Ordenadas.txt']:
        rows += parse(os.path.join(TXT, f), 'vendrell_nov')
    # quitar duplicados exactos (algún PDF repite cabecera)
    seen, uniq = set(), []
    for r in rows:
        k = (r['event'], r['session'], r['key'])
        if k in seen: continue
        seen.add(k); uniq.append(r)
    return uniq

EVENTS = {'vic_skc_abril': date(2026, 4, 26), 'vic_corto_sept': date(2026, 9, 27), 'vendrell_nov': date(2026, 11, 22)}

def fit_event(rows, lam_d=0.5, lam_k=2.0):
    # quitar sesiones mojadas y vueltas absurdas
    med = np.median([r['best'] for r in rows])
    by_s = {}
    for r in rows: by_s.setdefault(r['session'], []).append(r)
    keep = []
    for s, rs in by_s.items():
        sm = np.median([r['best'] for r in rs])
        if sm > med * 1.12: continue  # mojado
        keep += [r for r in rs if r['best'] < sm + 2.5]
    for it in range(2):
        drivers, karts, lap, sd, nr, res, keep2 = _solve(keep, lam_d, lam_k)
        keep = [r for r, e in zip(keep2, res) if e < max(0.9, 3 * sd)]
    drivers, karts, lap, sd, nr, res, _ = _solve(keep, lam_d, lam_k)
    return drivers, karts, lap, sd, nr

def _solve(keep, lam_d, lam_k):
    S = sorted({r['session'] for r in keep}); D = sorted({r['key'] for r in keep}); K = sorted({r['kart'] for r in keep})
    si = {s: i for i, s in enumerate(S)}; di = {d: i for i, d in enumerate(D)}; ki = {k: i for i, k in enumerate(K)}
    n = len(S) + len(D) + len(K)
    A = np.zeros((len(keep), n)); y = np.zeros(len(keep))
    for i, r in enumerate(keep):
        A[i, si[r['session']]] = 1; A[i, len(S) + di[r['key']]] = 1; A[i, len(S) + len(D) + ki[r['kart']]] = 1; y[i] = r['best']
    P = np.zeros(n); P[len(S):len(S) + len(D)] = lam_d; P[len(S) + len(D):] = lam_k
    x = np.linalg.solve(A.T @ A + np.diag(P), A.T @ y)
    dr = x[len(S):len(S) + len(D)]; kr = x[len(S) + len(D):]
    res = y - A @ x
    ns = {d: 0 for d in D}
    for r in keep: ns[r['key']] += 1
    lap = float(np.median(y))
    drivers = {d: dict(pct=float((dr[i] - dr.min()) / lap * 100), sec=float(dr[i]), n=ns[d]) for d, i in di.items()}
    karts = {int(k): float(kr[i] - kr.mean()) for k, i in ki.items()}
    return drivers, karts, lap, float(np.std(res)), len(keep), res, keep

def build(today=date(2026, 12, 17), half_life_months=3.0, prior_w=0.6):
    rows = load()
    names = {}
    for r in rows: names.setdefault(r['key'], {}).setdefault(r['name'], 0); names[r['key']][r['name']] += 1
    ev = {}
    info = {}
    for e in EVENTS:
        d, k, lap, sd, nr = fit_event([r for r in rows if r['event'] == e])
        ev[e] = d; info[e] = dict(lap=lap, resid_sd=sd, rows=nr, drivers=len(d), karts=k)
    # enlazar eventos: pct = b_e + r_d
    D = sorted({d for e in ev for d in ev[e]}); E = list(EVENTS)
    di = {d: i for i, d in enumerate(D)}
    rowsA, y, w = [], [], []
    for j, e in enumerate(E):
        age = (today - EVENTS[e]).days / 30.44
        we = 0.5 ** (age / half_life_months)
        for d, v in ev[e].items():
            a = np.zeros(len(E) + len(D)); a[j] = 1; a[len(E) + di[d]] = 1
            rowsA.append(a); y.append(v['pct']); w.append(we * min(1.0, v['n'] / 3))
    A = np.array(rowsA); y = np.array(y); W = np.diag(w)
    P = np.zeros(len(E) + len(D)); P[len(E):] = prior_w * 0.05  # ridge hacia la media
    x = np.linalg.solve(A.T @ W @ A + np.diag(P) + np.eye(len(P)) * 1e-9, A.T @ W @ y)
    lvl = x[len(E):]
    # centrar en media de pilotos
    out = []
    for d, i in di.items():
        per = {e: round(ev[e][d]['pct'], 3) for e in E if d in ev[e]}
        per.update({'n_' + e: ev[e][d]['n'] for e in E if d in ev[e]})
        nm = max(names[d], key=lambda s: (names[d][s], len(s)))
        out.append(dict(key=d, piloto=' '.join(w[:1] + w[1:].lower() if w.isupper() else w for w in nm.split()), lvl=float(lvl[i]),
                        carreras=sum(1 for e in E if d in ev[e]), **per))
    out.sort(key=lambda r: r['lvl'])
    best = out[0]['lvl']
    for p, r in enumerate(out, 1):
        r['puesto'] = p; r['gap_pct'] = round(r['lvl'] - best, 3)
    return out, info

if __name__ == '__main__':
    out, info = build()
    for e, v in info.items(): print(e, {k: (round(x, 3) if isinstance(x, float) else x) for k, x in v.items() if k != 'karts'})
    print(len(out), 'pilotos;', sum(r['carreras'] == 3 for r in out), 'con 3 carreras')
    for r in out[:30]: print(r['puesto'], r['piloto'], f"+{r['gap_pct']:.2f}%", r['carreras'])
    j = [r for r in out if r['key'] == 'JORDI CASTILLO'][0]
    print('JORDI', j)
    json.dump(dict(generated=str(date.today()), events={e: str(d) for e, d in EVENTS.items()}, pilots=out),
              open(os.path.join(os.path.dirname(__file__), 'ranking_208.json'), 'w'), ensure_ascii=False, indent=1)
