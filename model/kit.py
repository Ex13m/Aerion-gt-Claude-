"""Инструменты построения поверхностей: поля, сетка, резка, развёртка, экспорт."""
import json, struct
import numpy as np
from scipy.interpolate import CubicSpline, PchipInterpolator
from scipy.ndimage import map_coordinates, gaussian_filter
from scipy.spatial import cKDTree
from skimage.measure import marching_cubes
import fast_simplification as fs

A = np.asarray


def norm(v):
    return v / np.maximum(np.linalg.norm(v, axis=-1, keepdims=True), 1e-9)


def smin(a, b, k):
    h = np.clip(.5 + .5 * (b - a) / k, 0, 1)
    return b + (a - b) * h - k * h * (1 - h)


def smax(a, b, k):
    return -smin(-a, -b, k)


def step(a, b, x):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def grad(fn, p, e=6e-4):
    g = np.empty_like(p)
    for i in range(3):
        o = np.zeros(3)
        o[i] = e
        g[:, i] = fn(p + o) - fn(p - o)
    return g / (2 * e)


def project(fn, p, n=4, cap=.03):
    p = p.copy()
    for _ in range(n):
        g = grad(fn, p)
        f = fn(p)
        s = f / np.maximum((g * g).sum(1), 1e-6)
        d = g * s[:, None]
        L = np.linalg.norm(d, axis=1)
        d *= np.minimum(1, cap / np.maximum(L, 1e-9))[:, None]
        p -= d
    return p


def field_mesh(fn, lo, hi, cell, keep=1., mirror=False):
    """Сетка нулевой поверхности. mirror: считаем половину x>=0 и отражаем."""
    lo, hi = A(lo, float), A(hi, float)
    ax = [np.arange(lo[i], hi[i] + cell, cell) for i in range(3)]
    G = np.stack(np.meshgrid(*ax, indexing='ij'), -1).reshape(-1, 3)
    v = np.concatenate([fn(c) for c in np.array_split(G, max(1, len(G) // 400000))])
    v = v.reshape([len(a) for a in ax])
    V, F, _, _ = marching_cubes(v, 0., spacing=(cell,) * 3)
    V = V + lo
    F = F[:, ::-1]
    if keep < 1:
        V, F = fs.simplify(V.astype('f4'), F.astype('i4'), target_reduction=1 - keep, agg=3)
        V = V.astype(float)
    seam = np.abs(V[:, 0]) < 1e-4 if mirror else np.zeros(len(V), bool)
    V = project(fn, V)
    if mirror:
        V[seam, 0] = 0
        n = len(V)
        idx = np.arange(n) + n
        idx[seam] = np.arange(n)[seam]
        V = np.vstack([V, V * [-1, 1, 1]])
        F = np.vstack([F, idx[F][:, ::-1]])
        used = np.unique(F)
        r = -np.ones(len(V), int)
        r[used] = np.arange(len(used))
        V, F = V[used], r[F]
    N = norm(grad(fn, V))
    if mirror:
        N[np.abs(V[:, 0]) < 1e-6, 0] = 0
        N = norm(N)
    # ориентация
    fnm = np.cross(V[F[:, 1]] - V[F[:, 0]], V[F[:, 2]] - V[F[:, 0]])
    if (fnm * N[F].mean(1)).sum() < 0:
        F = F[:, ::-1]
    return Mesh(V, N, F)


class Mesh:
    def __init__(s, V, N, F, uv=None):
        s.V, s.N, s.F, s.uv = A(V, float), A(N, float), A(F, int), uv

    def copy(s):
        return Mesh(s.V.copy(), s.N.copy(), s.F.copy(), None if s.uv is None else s.uv.copy())

    def move(s, t):
        m = s.copy()
        m.V += t
        return m

    def scale(s, k):
        k = np.broadcast_to(A(k, float), 3)
        m = s.copy()
        m.V *= k
        m.N = norm(m.N / k)
        if np.prod(k) < 0:
            m.F = m.F[:, ::-1]
        return m

    def rot(s, axis, a):
        c, d = np.cos(a), np.sin(a)
        i, j = [(1, 2), (2, 0), (0, 1)]['xyz'.index(axis)]
        m = s.copy()
        for q in (m.V, m.N):
            x, y = q[:, i].copy(), q[:, j].copy()
            q[:, i], q[:, j] = c * x - d * y, d * x + c * y
        return m

    def __add__(s, o):
        uv = None
        if s.uv is not None or o.uv is not None:
            z = lambda m: np.zeros((len(m.V), 2)) if m.uv is None else m.uv
            uv = np.vstack([z(s), z(o)])
        return Mesh(np.vstack([s.V, o.V]), np.vstack([s.N, o.N]), np.vstack([s.F, o.F + len(s.V)]), uv)

    def flat(s):
        V = s.V[s.F].reshape(-1, 3)
        n = norm(np.cross(V[1::3] - V[::3], V[2::3] - V[::3]))
        return Mesh(V, np.repeat(n, 3, 0), np.arange(len(V)).reshape(-1, 3))


def join(ms):
    out = ms[0]
    if len(ms) == 1:
        return out
    n = 0
    V, N, F = [], [], []
    U = [] if any(m.uv is not None for m in ms) else None
    for m in ms:
        V.append(m.V), N.append(m.N), F.append(m.F + n)
        if U is not None:
            U.append(np.zeros((len(m.V), 2)) if m.uv is None else m.uv)
        n += len(m.V)
    return Mesh(np.vstack(V), np.vstack(N), np.vstack(F), None if U is None else np.vstack(U))


def clip(m, g):
    """Оставить g>0, точно разрезая треугольники."""
    s = g(m.V)
    s = np.where(np.abs(s) < 1e-7, 1e-7, s)
    ins = s[m.F] > 0
    k = ins.sum(1)
    keep = m.F[k == 3]
    V, N = [m.V], [m.N]
    edges = {}
    count = [len(m.V)]
    nv, nn, out = [], [], []

    def cut(a, b):
        key = (a, b) if a < b else (b, a)
        if key not in edges:
            t = s[a] / (s[a] - s[b])
            nv.append(m.V[a] + (m.V[b] - m.V[a]) * t)
            nn.append(m.N[a] + (m.N[b] - m.N[a]) * t)
            edges[key] = count[0]
            count[0] += 1
        return edges[key]

    for tri, i in zip(m.F[k == 1], ins[k == 1]):
        j = int(np.argmax(i))
        a, b, c = tri[j], tri[(j + 1) % 3], tri[(j + 2) % 3]
        out.append((a, cut(a, b), cut(a, c)))
    for tri, i in zip(m.F[k == 2], ins[k == 2]):
        j = int(np.argmin(i))
        a, b, c = tri[j], tri[(j + 1) % 3], tri[(j + 2) % 3]
        p, q = cut(b, a), cut(c, a)
        out += [(b, c, q), (b, q, p)]
    if nv:
        V.append(A(nv)), N.append(norm(A(nn)))
    F = np.vstack([keep, A(out, int).reshape(-1, 3)])
    V, N = np.vstack(V), np.vstack(N)
    a = np.linalg.norm(np.cross(V[F[:, 1]] - V[F[:, 0]], V[F[:, 2]] - V[F[:, 0]]), axis=1)
    F = F[a > 1e-12]
    u = np.unique(F)
    r = -np.ones(len(V), int)
    r[u] = np.arange(len(u))
    return Mesh(V[u], N[u], r[F])


def boundary(m):
    e = np.vstack([m.F[:, [0, 1]], m.F[:, [1, 2]], m.F[:, [2, 0]]])
    k = np.sort(e, 1)
    _, i, c = np.unique(k, axis=0, return_index=True, return_counts=True)
    return e[i[c == 1]]


def panel(m, depth=.022, inner=.35):
    """Листовая панель: отбортовка по кромкам и изнанка."""
    e = boundary(m)
    a, b = m.V[e[:, 0]], m.V[e[:, 1]]
    na, nb = m.N[e[:, 0]], m.N[e[:, 1]]
    r = .0035
    t = norm(b - a)
    sa, sb = norm(np.cross(t, na)), norm(np.cross(t, nb))   # наружу от панели
    # сглаживаем направление кромки по вершинам
    acc = np.zeros_like(m.V)
    np.add.at(acc, e[:, 0], sa)
    np.add.at(acc, e[:, 1], sb)
    acc = norm(acc)
    for _ in range(10):
        q = acc.copy()
        np.add.at(q, e[:, 0], acc[e[:, 1]])
        np.add.at(q, e[:, 1], acc[e[:, 0]])
        acc = norm(q)
    acc = norm(acc - m.N * (acc * m.N).sum(1, keepdims=True))
    sa, sb = acc[e[:, 0]], acc[e[:, 1]]
    rows = [(0, 0, 0.), (r * .7, -r * .3, .7), (r, -r, 1.), (r, -depth, 1.)]
    V, N, F = [], [], []
    n = len(e)
    for (o, d, w) in rows:
        for p, q, s in ((a, na, sa), (b, nb, sb)):
            V.append(p + s * o + q * d)
            N.append(norm(q * (1 - w) + s * w))
    for i in range(len(rows) - 1):
        a0, b0, a1, b1 = [np.arange(n) + n * (2 * i + j) for j in range(4)]
        F += [np.stack([a0, a1, b1], 1), np.stack([a0, b1, b0], 1)]
    rim = Mesh(np.vstack(V), np.vstack(N), np.vstack(F))
    fnm = np.cross(rim.V[rim.F[:, 1]] - rim.V[rim.F[:, 0]], rim.V[rim.F[:, 2]] - rim.V[rim.F[:, 0]])
    bad = (fnm * rim.N[rim.F].mean(1)).sum(1) < 0
    rim.F[bad] = rim.F[bad][:, ::-1]
    back = Mesh(m.V - m.N * depth * .8, -m.N, m.F[:, ::-1])
    if inner < 1:
        V2, F2 = fs.simplify(back.V.astype('f4'), back.F.astype('i4'), target_reduction=1 - inner)
        t = cKDTree(back.V)
        back = Mesh(V2, back.N[t.query(V2)[1]], F2)
    return m + rim, back


# ---------- готовые тела ----------
def sweep(path, prof, up=(0, 1, 0), closed=False, caps=True, scale=None, flat=False):
    """Протяжка профиля (u вбок, v вверх) вдоль пути."""
    P = A(path, float)
    n, k = len(P), len(prof)
    prof = A(prof, float)
    T = norm(np.roll(P, -1, 0) - np.roll(P, 1, 0)) if closed else norm(np.gradient(P, axis=0))
    U = np.broadcast_to(A(up, float), P.shape)
    S = norm(np.cross(T, U))
    U = np.cross(S, T)
    sc = np.ones(n) if scale is None else A(scale, float)
    V = P[:, None] + (S[:, None] * prof[None, :, :1] + U[:, None] * prof[None, :, 1:2]) * sc[:, None, None]
    d = np.roll(prof, -1, 0) - np.roll(prof, 1, 0)
    pn = norm(np.stack([d[:, 1], -d[:, 0]], 1))
    area = .5 * (prof[:, 0] * np.roll(prof[:, 1], -1) - np.roll(prof[:, 0], -1) * prof[:, 1]).sum()
    if area < 0:
        pn = -pn
    N = S[:, None] * pn[None, :, :1] + U[:, None] * pn[None, :, 1:2]
    i = np.arange(n if closed else n - 1)[:, None]
    j = np.arange(k)[None]
    a, b = i * k + j, i * k + (j + 1) % k
    c, e = ((i + 1) % n) * k + (j + 1) % k, ((i + 1) % n) * k + j
    F = np.concatenate([np.stack([a, b, c], -1).reshape(-1, 3), np.stack([a, c, e], -1).reshape(-1, 3)])
    m = Mesh(V.reshape(-1, 3), N.reshape(-1, 3), F)
    fix(m)
    if not closed and caps:
        for q, sgn in ((0, -1), (n - 1, 1)):
            r = V[q]
            cc = r.mean(0)
            W = np.vstack([r, cc])
            f = np.stack([np.arange(k), (np.arange(k) + 1) % k, np.full(k, k)], 1)
            cm = Mesh(W, np.repeat((T[q] * sgn)[None], k + 1, 0), f)
            fix(cm)
            m = m + cm
    return m.flat() if flat else m


def fix(m):
    f = np.cross(m.V[m.F[:, 1]] - m.V[m.F[:, 0]], m.V[m.F[:, 2]] - m.V[m.F[:, 0]])
    bad = (f * m.N[m.F].mean(1)).sum(1) < 0
    m.F[bad] = m.F[bad][:, ::-1]
    return m


def circ(r, n=10, ry=None):
    a = np.arange(n) / n * 2 * np.pi
    return np.stack([np.cos(a) * r, np.sin(a) * (ry or r)], 1)


def tube(pts, r=.01, n=8, seg=40, closed=False):
    pts = A(pts, float)
    if len(pts) > 2 and seg:
        t = np.r_[0, np.cumsum(np.linalg.norm(np.diff(pts, axis=0), axis=1))]
        pts = CubicSpline(t, pts)(np.linspace(0, t[-1], seg))
    up = (0, 1, 0) if abs(norm(pts[-1] - pts[0])[1]) < .9 else (1, 0, 0)
    return sweep(pts, circ(r, n), up=up, closed=closed)


def lathe(prof, n=48, arc=(0, 2 * np.pi)):
    """Тело вращения вокруг Y из профиля (r, y), сглаживание по излому 35°."""
    P = A(prof, float)
    seg = norm(np.diff(P, axis=0))
    nn = np.stack([seg[:, 1], -seg[:, 0]], 1)
    rows = []
    for i in range(len(P) - 1):
        for e in (0, 1):
            j = i + e
            o = i - 1 if e == 0 else i + 1
            q = nn[i]
            if 0 <= o < len(nn) and nn[i] @ nn[o] > .82:
                q = norm(nn[i] + nn[o])
            rows.append((P[j], q))
    full = abs(arc[1] - arc[0] - 2 * np.pi) < 1e-6
    a = np.linspace(*arc, n + 1)
    V = [np.stack([p[0] * np.cos(a), np.full_like(a, p[1]), p[0] * np.sin(a)], 1) for p, _ in rows]
    N = [np.stack([q[0] * np.cos(a), np.full_like(a, q[1]), q[0] * np.sin(a)], 1) for _, q in rows]
    F = []
    k = n + 1
    for i in range(0, len(rows), 2):
        x = np.arange(n) + i * k
        F += [np.stack([x, x + 1, x + 1 + k], 1), np.stack([x, x + 1 + k, x + k], 1)]
    m = Mesh(np.vstack(V), np.vstack(N), np.vstack(F))
    ar = np.linalg.norm(np.cross(m.V[m.F[:, 1]] - m.V[m.F[:, 0]], m.V[m.F[:, 2]] - m.V[m.F[:, 0]]), axis=1)
    m.F = m.F[ar > 1e-10]
    return fix(m)


def box(sx, sy, sz, r=.01, seg=2):
    """Прямоугольник со скруглением."""
    h = A([sx, sy, sz], float) / 2
    r = min(r, h.min() * .98)
    V, N, F = [], [], []
    n = seg + 1
    c = 0
    for ax in range(3):
        for sg in (-1, 1):
            u, w = (ax + 1) % 3, (ax + 2) % 3
            t = np.concatenate([np.linspace(-1, 0, n) * 1., np.linspace(0, 1, n)])
            su = np.r_[-np.ones(n), np.ones(n)]
            ang = t * np.pi / 4
            K = 2 * n
            I, J = np.meshgrid(np.arange(K), np.arange(K), indexing='ij')
            d = np.zeros((K, K, 3))
            d[..., ax] = sg
            d[..., u] = np.tan(ang[I])
            d[..., w] = np.tan(ang[J])
            d = norm(d)
            core = np.zeros((K, K, 3))
            core[..., ax] = sg * (h[ax] - r)
            core[..., u] = su[I] * (h[u] - r)
            core[..., w] = su[J] * (h[w] - r)
            V.append((core + d * r).reshape(-1, 3))
            N.append(d.reshape(-1, 3))
            i = (np.arange(K - 1)[:, None] * K + np.arange(K - 1)[None]).ravel() + c
            F += [np.stack([i, i + K, i + K + 1], 1), np.stack([i, i + K + 1, i + 1], 1)]
            c += K * K
    return fix(Mesh(np.vstack(V), np.vstack(N), np.vstack(F)))


# ---------- поля-примитивы ----------
def sd_box(p, c, h, r):
    q = np.abs(p - A(c)) - A(h) + r
    return np.linalg.norm(np.maximum(q, 0), axis=1) + np.minimum(q.max(1), 0) - r


def sd_cap(p, a, b, r0, r1=None):
    a, b = A(a, float), A(b, float)
    r1 = r0 if r1 is None else r1
    ba = b - a
    t = np.clip(((p - a) @ ba) / (ba @ ba), 0, 1)
    return np.linalg.norm(p - a - t[:, None] * ba, axis=1) - (r0 + (r1 - r0) * t)


def rx(p, c, a):
    """Поворот координат вокруг оси X через точку c."""
    q = p - A(c)
    s, k = np.sin(a), np.cos(a)
    return np.stack([q[:, 0], k * q[:, 1] + s * q[:, 2], -s * q[:, 1] + k * q[:, 2]], 1)


# ---------- затенение и экспорт ----------
def bake_ao(items, rays=72, far=1.1, seed=3):
    """items: [(Mesh, occluder?)] в мировых координатах. Возвращает AO по вершинам."""
    import trimesh
    from trimesh.ray.ray_pyembree import RayMeshIntersector
    oc = join([m for m, o in items if o])
    tm = trimesh.Trimesh(oc.V, oc.F, process=False)
    R = RayMeshIntersector(tm)
    rng = np.random.default_rng(seed)
    i = np.arange(rays) + .5
    ph = np.pi * (1 + 5 ** .5) * i
    z = np.sqrt(1 - i / rays)
    base = np.stack([np.cos(ph) * np.sqrt(1 - z * z), np.sin(ph) * np.sqrt(1 - z * z), z], 1)
    res = []
    for m, _ in items:
        n = m.N
        h = np.where(np.abs(n[:, :1]) > .7, [[0, 1., 0]], [[1., 0, 0]])
        t = norm(np.cross(h, n))
        b = np.cross(n, t)
        out = np.zeros(len(n))
        for d in base:
            D = t * d[0] + b * d[1] + n * d[2]
            O = m.V + n * .004 + D * .002
            hit = R.intersects_first(O, D)
            # дальность ограничиваем вторым запросом по месту попадания
            k = hit >= 0
            if k.any():
                tr = oc.V[oc.F[hit[k]]]
                fn_ = np.cross(tr[:, 1] - tr[:, 0], tr[:, 2] - tr[:, 0])
                den = (fn_ * D[k]).sum(1)
                dist = ((tr[:, 0] - O[k]) * fn_).sum(1) / np.where(np.abs(den) < 1e-12, 1e-12, den)
                w = np.zeros(len(n))
                w[k] = np.clip(1 - dist / far, 0, 1)
                out += w
        res.append(1 - out / rays)
    return res


class GLB:
    def __init__(s):
        s.bin = bytearray()
        s.j = dict(asset=dict(version='2.0', generator='AERION kit'), scene=0, scenes=[dict(nodes=[])], nodes=[], meshes=[],
                   materials=[], accessors=[], bufferViews=[], extensionsUsed=['KHR_mesh_quantization'],
                   extensionsRequired=['KHR_mesh_quantization'])
        s.mat = {}

    def view(s, a, target):
        while len(s.bin) % 4:
            s.bin.append(0)
        o = len(s.bin)
        b = a.tobytes()
        s.bin += b
        d = dict(buffer=0, byteOffset=o, byteLength=len(b), target=target)
        if target == 34962:
            d['byteStride'] = a.strides[0]
        s.j['bufferViews'].append(d)
        return len(s.j['bufferViews']) - 1

    def acc(s, a, comp, typ, target, **k):
        s.j['accessors'].append(dict(bufferView=s.view(a, target), componentType=comp, count=len(a) if typ != 'SCALAR' else a.size, type=typ, **k))
        return len(s.j['accessors']) - 1

    def material(s, name, **k):
        s.mat[name] = len(s.j['materials'])
        s.j['materials'].append(dict(name=name, **k))

    def mesh(s, name, prims, q, off):
        """prims: [(Mesh, mat, ao)]; позиции в int16 с шагом q."""
        P = []
        for m, mat, ao in prims:
            v = np.zeros((len(m.V), 4), '<i2')
            v[:, :3] = np.round((m.V - off) / q)
            n = np.zeros((len(m.V), 4), 'i1')
            n[:, :3] = np.round(norm(m.N) * 127)
            at = dict(POSITION=s.acc(v, 5122, 'VEC3', 34962, min=v[:, :3].min(0).tolist(), max=v[:, :3].max(0).tolist()),
                      NORMAL=s.acc(n, 5120, 'VEC3', 34962, normalized=True))
            c = np.zeros((len(m.V), 4), 'u1')
            c[:, :3] = np.round(np.clip(ao, 0, 1) * 255)[:, None]
            c[:, 3] = 255 if getattr(m, 'a', None) is None else np.round(np.clip(m.a, 0, 1) * 255)
            at['COLOR_0'] = s.acc(c, 5121, 'VEC4', 34962, normalized=True)
            if m.uv is not None:
                u = np.round(np.clip(m.uv, 0, 1) * 65535).astype('<u2')
                at['TEXCOORD_0'] = s.acc(u, 5123, 'VEC2', 34962, normalized=True)
            f = m.F.ravel()
            f = f.astype('<u4') if len(m.V) > 65535 else f.astype('<u2')
            P.append(dict(attributes=at, indices=s.acc(f, 5125 if f.dtype == '<u4' else 5123, 'SCALAR', 34963), material=s.mat[mat]))
        s.j['meshes'].append(dict(name=name, primitives=P))
        return len(s.j['meshes']) - 1

    def node(s, parent=None, **k):
        s.j['nodes'].append(k)
        i = len(s.j['nodes']) - 1
        if parent is None:
            s.j['scenes'][0]['nodes'].append(i)
        else:
            s.j['nodes'][parent].setdefault('children', []).append(i)
        return i

    def save(s, path):
        while len(s.bin) % 4:
            s.bin.append(0)
        s.j['buffers'] = [dict(byteLength=len(s.bin))]
        j = json.dumps(s.j, separators=(',', ':')).encode()
        j += b' ' * (-len(j) % 4)
        with open(path, 'wb') as f:
            f.write(struct.pack('<4sII', b'glTF', 2, 28 + len(j) + len(s.bin)))
            f.write(struct.pack('<I4s', len(j), b'JSON') + j)
            f.write(struct.pack('<I4s', len(s.bin), b'BIN\0') + bytes(s.bin))
