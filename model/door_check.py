"""Ход двери: поворот вокруг оси петель и зазор до всего неподвижного. Читает готовую модель."""
import json, struct, sys
import numpy as np
from scipy.spatial import cKDTree
import trimesh
def load(path):
    b = open(path, 'rb').read(); n = struct.unpack('<I', b[12:16])[0]; j = json.loads(b[20:20 + n]); bn = b[28 + n:]
    ct = {5122: 'i2', 5123: 'u2', 5125: 'u4', 5120: 'i1', 5121: 'u1'}; k = {'SCALAR': 1, 'VEC2': 2, 'VEC3': 3, 'VEC4': 4}
    def acc(i):
        a = j['accessors'][i]; v = j['bufferViews'][a['bufferView']]; w = k[a['type']]; t = np.dtype(ct[a['componentType']]); st = v.get('byteStride') or w * t.itemsize
        r = np.frombuffer(bn, 'u1', count=st * (a['count'] - 1) + w * t.itemsize, offset=v['byteOffset'] + a.get('byteOffset', 0))
        return np.lib.stride_tricks.as_strided(r, (a['count'], w * t.itemsize), (st, 1)).copy().view(t).reshape(a['count'], w)
    out = {}
    for nd in j['nodes']:
        if 'children' not in nd or nd.get('name') == 'AERION_GT': continue
        g = j['nodes'][nd['children'][0]]; M = j['meshes'][g['mesh']]; q = g['scale'][0]
        out[nd['name']] = (np.array(nd.get('translation', [0, 0, 0])), {j['materials'][p['material']]['name']: (acc(p['attributes']['POSITION'])[:, :3] * q * np.array(nd.get('scale', [1, 1, 1])), acc(p['indices']).reshape(-1, 3)) for p in M['primitives']}, nd.get('rotation'))
    return out
AMAX = 76
def door(P):
    o, d, _ = P['doorL']; q = {('дверь', k): v for k, v in d.items()}
    if 'pane' in P or 'pane_L' in P: q.update({('стекло', k): v for k, v in P.get('pane_L', P.get('pane'))[1].items()})
    return o, q
def turn(V, a, o):
    c, s = np.cos(np.radians(a)), np.sin(np.radians(a)); return np.stack([V[:, 0] * c - V[:, 1] * s, V[:, 0] * s + V[:, 1] * c, V[:, 2]], 1) + o
FIX = ('cage', 'canopy', 'fairing', 'nose', 'tail', 'sill', 'tub', 'lip', 'dash', 'console', 'seat_FL', 'seat_RL')
def hits(P, verbose=1):
    from trimesh.ray.ray_pyembree import RayMeshIntersector
    o, parts = door(P); R = {}
    for n in FIX:
        t, m, _ = P[n]
        for mt, (V, F) in m.items():
            if n == 'cage' and mt == 'Suede': continue      # вилка петли, соприкасается по замыслу
            m_ = trimesh.Trimesh(V + t, F, process=False); R[n + '/' + mt] = (RayMeshIntersector(m_), m_)
    worst = {}
    for a in np.r_[np.arange(0, 10, 1.), np.arange(10, AMAX + .1, 3)]:
        for mt, (V, F) in parts.items():
            W = turn(V, a, o); e = np.vstack([F[:, [0, 1]], F[:, [1, 2]], F[:, [2, 0]]]); e = np.unique(np.sort(e, 1), axis=0)
            A, B = W[e[:, 0]], W[e[:, 1]]; L = np.linalg.norm(B - A, axis=1); ok = L > 1e-6; A, B, L = A[ok], B[ok], L[ok]
            for k, (r, m) in R.items():
                i = r.intersects_first(A, (B - A) / L[:, None]); h = np.flatnonzero(i >= 0)
                if not len(h): continue
                tri = m.triangles[i[h]]; nn = np.cross(tri[:, 1] - tri[:, 0], tri[:, 2] - tri[:, 0]); D = (B - A)[h] / L[h, None]; den = (nn * D).sum(1); den = np.where(np.abs(den) < 1e-14, 1e-14, den)
                t_ = ((tri[:, 0] - A[h]) * nn).sum(1) / den; z = t_ < L[h]
                if z.any(): worst.setdefault((mt, k), []).append((a, int(z.sum()), (A[h] + D * t_[:, None])[z].mean(0).round(2).tolist()))
    if verbose:
        for k, v in sorted(worst.items(), key=lambda x: -sum(y[1] for y in x[1])): print(k, 'углы', [int(x[0]) for x in v][:9], 'шт', max(x[1] for x in v), v[len(v) // 2][2])
    return worst
def gaps(P):
    """Наименьший зазор на каждом угле между дверью и всем неподвижным, мм."""
    o, parts = door(P); Q, N = [], []
    for n in FIX:
        t, m, _ = P[n]
        for mt, (V, F) in m.items():
            if n == 'cage' and mt == 'Suede': continue
            m_ = trimesh.Trimesh(V + t, F, process=False); k = int(min(160000, m_.area / 1.2e-5)); p, _ = trimesh.sample.sample_surface(m_, k, seed=1); Q += [p, V + t]; N += [n + '/' + mt] * (len(p) + len(V))
    T = cKDTree(np.vstack(Q)); N = np.array(N); out = []
    S = {k: np.vstack([V, trimesh.sample.sample_surface(trimesh.Trimesh(V, F, process=False), int(min(90000, trimesh.Trimesh(V, F, process=False).area / 4e-5)), seed=2)[0]]) for k, (V, F) in parts.items() if k[1] != 'Cage' or k[0] != 'дверь' or 1}
    for a in np.r_[0, 1, 2, 3, 5, 8, 12, 20, 35, 50, AMAX]:
        best = (9, '', '', '')
        for k, V in S.items():
            W = turn(V, a, o)
            if k == ('дверь', 'Cage'): W = W[np.hypot(V[:, 0], V[:, 1]) > .05]   # ушки петель
            d, i = T.query(W, distance_upper_bound=.05)
            j = d.argmin()
            if np.isfinite(d[j]) and d[j] < best[0]: best = (d[j], k, N[i[j]], W[j].round(2).tolist())
        out.append((float(a), round(best[0] * 1000, 1), best[1], best[2], best[3])); print('  %3d°  зазор %s' % (a, '%.1f мм' % (best[0] * 1000) if best[0] < 1 else 'больше 50 мм'), best[1:])
    return out
def envelope(P):
    o, parts = door(P); V = np.vstack([v for v, _ in parts.values()]); W = np.vstack([turn(V, a, o) for a in np.arange(0, AMAX + .1, 1.)]); L = turn(V, AMAX, o)
    low = L[np.abs(L[:, 0]) > .55]
    return dict(reach=round(float(W[:, 0].max()), 2), top=round(float(W[:, 1].max()), 2), head=round(float(low[:, 1].min()), 2))
def eject(P):
    """Сброс бокового стекла наружу: рамка двери и каркас не должны его держать."""
    from trimesh.ray.ray_pyembree import RayMeshIntersector
    o, d, _ = P['doorL']; R = {'дверь/' + k: trimesh.Trimesh(V + o, F, process=False) for k, (V, F) in d.items()}
    for n in ('cage', 'nose', 'tail', 'canopy', 'fairing'):
        for k, (V, F) in P[n][1].items(): R[n + '/' + k] = trimesh.Trimesh(V + P[n][0], F, process=False)
    t, m, _ = P['pane_L']; V, F = m['Glass']; e = np.unique(np.sort(np.vstack([F[:, [0, 1]], F[:, [1, 2]], F[:, [2, 0]]]), 1), axis=0); D0 = np.array([.90, .43, 0.]); D0 /= np.linalg.norm(D0); bad = {}
    I = {k: RayMeshIntersector(q) for k, q in R.items()}
    for s in (0, .004, .01, .02, .04, .08, .15, .3):
        W = V + t + D0 * s; A, B = W[e[:, 0]], W[e[:, 1]]; L = np.linalg.norm(B - A, axis=1)
        for k, q in I.items():
            f = q.intersects_first(A, (B - A) / L[:, None]); h = np.flatnonzero(f >= 0)
            if len(h):
                tr = R[k].triangles[f[h]]; nn = np.cross(tr[:, 1] - tr[:, 0], tr[:, 2] - tr[:, 0]); D = (B - A)[h] / L[h, None]; den = (nn * D).sum(1); den = np.where(np.abs(den) < 1e-14, 1e-14, den); c = ((tr[:, 0] - A[h]) * nn).sum(1) / den < L[h]
                if c.any(): bad.setdefault(k, []).append((s, int(c.sum()), (A[h][c]).mean(0).round(2).tolist()))
    print('сброс стекла, помехи:', bad or 'нет'); return len(bad)
def flipped(P):
    """Машина на крыше: на что она ложится и сколько места под боковыми окнами."""
    def rot(q): x, y, z, w = q; return np.array([[1 - 2 * (y * y + z * z), 2 * (x * y - z * w), 2 * (x * z + y * w)], [2 * (x * y + z * w), 1 - 2 * (x * x + z * z), 2 * (y * z - x * w)], [2 * (x * z - y * w), 2 * (y * z + x * w), 1 - 2 * (x * x + y * y)]])
    V = np.vstack([(v @ rot(q).T if q else v) + t for n, (t, m, q) in P.items() if not n.startswith(('manikin', 'leg', 'flap', 'pane')) for v, _ in m.values()]); H = trimesh.convex.convex_hull(V); com = np.array([0, .36, -.05]); best = None
    for f, n in zip(H.triangles, H.face_normals):
        if n[1] < .5: continue
        k = (f[0] - com) @ n; b = trimesh.triangles.points_to_barycentric(f[None], (com + n * k)[None])[0]
        if best is None or b.min() > best[0]: best = (b.min(), f, n)
    _, f, n = best
    if n[0] < 0: n = n * [-1, 1, 1]; f = f * [-1, 1, 1]
    if abs(n[0]) < .05: print('ложится ровно')
    out = {}
    for s in 'LR':
        g = (f[0] - (P['pane_' + s][1]['Glass'][0] + P['pane_' + s][0])) @ n; out[s] = [round(float(g.min()), 2), round(float(g.max()), 2)]
    print('на крыше: нормаль', n.round(3), 'окна до земли', out); return dict(n=[round(float(q), 4) for q in n], d=round(float(f[0] @ n), 4), win=[out['L'], out['R']])
def mass(P):
    """Масса двери по площадям: стекло поликарбонат 6 мм, панель углепластик 2,2 мм, рёбра титан 1,5 мм."""
    o, parts = door(P); T = 0.; J = np.zeros(2)
    sp = {'Glass': (.006, 1200), 'Paint': (.0022, 1600), 'Cage': (.0015, 4430), 'Gloss': (.0012, 1600), 'Leather': (.006, 300), 'Chrome': (.004, 2700)}
    for (_, mt), (V, F) in parts.items():
        if mt not in sp: continue
        t, r = sp[mt]; tr = V[F]; a = np.linalg.norm(np.cross(tr[:, 1] - tr[:, 0], tr[:, 2] - tr[:, 0]), axis=1) / 2; m = a * t * r; T += m.sum(); J += (tr.mean(1)[:, :2] * m[:, None]).sum(0)
    T += 6.                                                # замок, штыри, проводка, петли
    c = J / T; r = np.hypot(*c); f0 = np.arctan2(c[1], c[0]); A = np.radians(np.arange(0, AMAX + 1.)); M = T * 9.81 * r * np.cos(f0 + A)
    X = np.stack([np.ones_like(A), -A], 1); (t0, k), *_ = np.linalg.lstsq(X, M, rcond=None)      # торсион в хребте: линейная пружина под кривую веса
    res = M - (t0 - k * A); arm = 1.15
    return dict(kg=round(T), torque=round(float(M.max())), spring=round(float(t0)), hand=round(float(np.abs(res).max() / arm)))
def exits():
    """Какой эллипс проходит в боковой проём без стекла. Развёртка поверхности: вдоль машины и по дуге сечения."""
    src = open('build.py').read().split("# ---------- фонарь кабины")[0]; G = {}; exec(src, G); import cage as K
    C = K.Canopy(G['hull_top']); RB, DR = K.ribs(C), K.door_ribs(C); cf, df = K.field(C, RB, .0045, keep=True), K.field(C, DR, .0045, False)
    z = np.arange(-1.40, 1.16, .012); v = np.linspace(.0, .86, 60); Z, V = np.meshgrid(z, v, indexing='ij'); Q = C.side(Z.ravel(), V.ravel()); N = C.normal(Q); n = Z.shape
    W = np.r_['1', np.zeros((n[0], 1)), np.cumsum(np.linalg.norm(np.diff(Q.reshape(n + (3,)), axis=1), axis=2), 1)]
    ok = (K.door(Q, 1) > .012) & (V.ravel() < C.cantv(Z.ravel())) & (Q[:, 1] > C.y0(Q[:, 2]) + .030)
    for t in (0., .02, .045, .07, .10, .13): ok &= (cf(Q - N * t) > .002)
    ok &= df(Q) > .002
    pts = np.stack([Z.ravel(), W.ravel()], 1); bad = cKDTree(pts[~ok]); good = pts[ok]; out = {}
    from scipy.spatial import cKDTree as KD
    for nm, sel in (('front', good[:, 0] > -.25), ('rear', good[:, 0] < -.35)):
        best = (0,); bp = pts[~ok]
        for c in good[sel][::3]:
            d = bp - c; d = d[np.hypot(*d.T) < .5]
            for a in np.radians(np.arange(0, 180, 10)):
                x, y = d[:, 0] * np.cos(a) + d[:, 1] * np.sin(a), -d[:, 0] * np.sin(a) + d[:, 1] * np.cos(a); k = np.sqrt((x / .330) ** 2 + (y / .2415) ** 2).min()
                if k > best[0]: best = (k, c.round(2).tolist(), round(np.degrees(a)))
        out[nm] = [round(best[0] * 483), round(best[0] * 660)]; print('  проём', nm, 'эллипс %d × %d мм' % tuple(out[nm]), 'центр z, дуга', best[1:], 'площадь %.2f м²' % (ok[(pts[:, 0] > -.25) if nm == 'front' else (pts[:, 0] < -.35)].sum() * .012 * W[:, -1].mean() / 59))
    return out
if __name__ == '__main__':
    p = sys.argv[1] if len(sys.argv) > 1 else 'aerion-gt.glb'; P = load(p); w = hits(P); print('столкновений:', len(w)); g = gaps(P); e = envelope(P); m = mass(P); print(e, m); x = exits(); ej = eject(P); fl = flipped(P)
    mv = [q for q in g if q[0] >= 2]; j = json.load(open('fit.json')); j['door'] = dict(hits=len(w), angle=AMAX, shut=g[0][1], start=min(q[1] for q in g if q[0] < 2), move=min(q[1] for q in mv), **e, **m, exit=x, eject=ej, flip=fl); json.dump(j, open('fit.json', 'w')); print(j['door'])
