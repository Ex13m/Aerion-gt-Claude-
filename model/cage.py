"""Фонарь кабины, силовой каркас безопасности и его расчёт балочной моделью.

Форма фонаря: длинный козырёк от носа, плечи шире, чем у прежнего овала, стекло заваливается внутрь,
крыша с двумя пузырями над головами, корма срезана (Kamm). Каркас: кривые на поверхности фонаря,
вокруг них гладкое поле расстояния, поэтому узлы срастаются как кость.
"""
import json
import numpy as np
from scipy.spatial import cKDTree
from kit import *

TA, SA, SB = .135, 2.75, 2.0                               # завал стекла и показатели сечения


class Canopy:
    Z0, Z1 = 1.98, -2.30

    def __init__(s, hull_top):
        s.hull_top = hull_top
        z = A([1.98, 1.93, 1.80, 1.55, 1.20, .80, .30, -.20, -.70, -1.20, -1.70, -2.10, -2.30])
        w = A([0, .185, .350, .505, .628, .712, .772, .792, .764, .676, .540, .402, .345])
        y = A([0, 0, .812, .945, 1.118, 1.278, 1.408, 1.466, 1.484, 1.440, 1.284, 1.092, .980])
        s.tn = s.t(z)
        s.w_ = CubicSpline(s.tn, w)
        h = y - hull_top(np.maximum(w, 1e-4), z)
        h[0], h[1] = 0, .022
        s.h_ = CubicSpline(s.tn, h, bc_type=((1, 0.), 'not-a-knot'))

    def t(s, z):
        return np.sqrt(np.clip((s.Z0 - z) / (s.Z0 - s.Z1), 0, 1))

    def w(s, z):
        return np.maximum(s.w_(s.t(z)), 1e-4)

    def h(s, z):
        return np.maximum(s.h_(s.t(z)), 1e-4)

    def y0(s, z):
        q = np.atleast_1d(np.asarray(z, float))
        return (s.hull_top(s.w(q), q) - .004).reshape(np.shape(z))

    def dip(s, x, z):                                      # ложбина между двумя пузырями крыши
        return .020 * np.exp(-(x / .17) ** 2) * step(.75, .15, z) * step(-1.75, -.9, z)

    def at(s, z, th):
        """Точка по продольной координате и углу сечения (0 левый борт, pi правый)."""
        z = np.asarray(z, float) + 0 * th
        c, k = np.cos(th), np.abs(np.sin(th))
        v = k ** (2 / SB)
        x = s.w(z) * np.sign(c) * np.abs(c) ** (2 / SA) * (1 - TA * v)
        return np.stack([x, s.y0(z) + s.h(z) * v - s.dip(x, z) * v, z], -1)

    def side(s, z, v):
        """Точка на левом борту на доле высоты v."""
        z = np.asarray(z, float)
        x = s.w(z) * (1 - TA * v) * np.maximum(1 - v ** SB, 0) ** (1 / SA)
        return np.stack([x, s.y0(z) + s.h(z) * v - s.dip(x, z) * v, z + 0 * v], -1)

    def roof(s, z, x):
        z, x = np.asarray(z, float), np.asarray(x, float)
        v = np.ones_like(z + x)
        for _ in range(12):
            v = np.maximum(1 - np.minimum(np.abs(x) / (s.w(z) * (1 - TA * v)), .999) ** SA, 0) ** (1 / SB)
        return np.stack([x + 0 * v, s.y0(z) + s.h(z) * v - s.dip(x, z) * v, z + 0 * v], -1)

    def f(s, p):
        x, y, z = p.T
        z = np.clip(z, s.Z1, s.Z0 - .01)
        w, h, y0 = s.w(z), s.h(z), s.y0(z)
        v = np.clip((y + s.dip(x, z) - y0) / h, 0, 3)
        return (np.abs(x) / (w * np.maximum(1 - TA * np.minimum(v, 1.2), .2))) ** SA + v ** SB - 1

    def sd(s, p):
        """Приближённое расстояние до поверхности фонаря, минус внутри."""
        g = np.linalg.norm(grad(s.f, p, 8e-4), axis=1)
        return s.f(p) / np.maximum(g, .6)

    def normal(s, p):
        n = norm(grad(s.f, p, 8e-4))
        return n

    def mesh(s, nt=130, nh=84):
        T, Q = np.meshgrid(np.linspace(.012, 1, nt), np.linspace(1e-3, np.pi - 1e-3, nh), indexing='ij')
        z = s.Z0 - (s.Z0 - s.Z1) * T ** 2
        V = s.at(z.ravel(), Q.ravel())
        N = s.normal(V)
        i = (np.arange(nt - 1)[:, None] * nh + np.arange(nh - 1)[None]).ravel()
        m = fix(Mesh(V, N, np.vstack([np.stack([i, i + 1, i + nh + 1], 1), np.stack([i, i + nh + 1, i + nh], 1)])))
        return m

    def tail(s, nh=84):
        """Срез кормы: мягкий край и вогнутая площадка."""
        q = np.linspace(1e-3, np.pi - 1e-3, nh)
        e = s.at(np.full(nh, s.Z1), q)
        c = A([0, e[:, 1].min(), s.Z1])
        rows, k_, dz = [], [1, .992, .972, .940, .90, .60, .05], [0, -.006, -.013, -.018, -.020, -.012, -.008]
        for k, d in zip(k_, dz):
            r = c + (e - c) * k
            r[:, 2] = s.Z1 + d
            rows.append(r)
        V = np.stack(rows)
        N = norm(np.cross(np.gradient(V, axis=0), np.gradient(V, axis=1)))
        N[0] = s.normal(e)
        if N[3, nh // 2, 2] > 0:
            N[1:] *= -1
        i = (np.arange(len(k_) - 1)[:, None] * nh + np.arange(nh - 1)[None]).ravel()
        return fix(Mesh(V.reshape(-1, 3), N.reshape(-1, 3), np.vstack([np.stack([i, i + 1, i + nh + 1], 1), np.stack([i, i + nh + 1, i + nh], 1)])))

    def outline(s, n=500):
        z = s.Z0 - (s.Z0 - s.Z1) * np.linspace(0, 1, n) ** 2
        p = np.stack([s.w(z), z], 1)
        p[0, 0] = 0
        return np.vstack([p, [[0, s.Z1]], (p * [-1, 1])[1:][::-1]])


# ---------- линии реза дверей ----------
sp = lambda x, k=.05: .5 * (x + np.sqrt(x * x + k * k))
zfront = lambda y: 1.120 - 1.36 * sp(y - .77) + .04 * (y - .77)
zrear = lambda y: -1.335 + .41 * sp(y - .80) - .04 * (y - .80)
zmain = lambda y: -.315 + .14 * (y - .75)
hinge = lambda z: .082 + .235 * step(-.34, .24, z) + .075 * step(-.55, -1.12, z)


spd = lambda x, k=.05: .5 * (1 + x / np.sqrt(x * x + k * k))


def door(V, sgn, gap=0.):
    """Расстояние внутрь двери. У кольцевых каналов шов уходит от них, чтобы угол двери не цеплял гондолу."""
    x, y, z = sgn * V[:, 0], V[:, 1], V[:, 2]
    b, db_ = .85 * sp(x - 1.17, .07), .85 * spd(x - 1.17, .07)
    f = (zfront(y) - z - b) / np.sqrt(1 + (1.36 * spd(y - .77) - .04) ** 2 + db_ ** 2)
    r = (z - zrear(y) - b) / np.sqrt(1 + (.41 * spd(y - .80) - .04) ** 2 + db_ ** 2)
    return np.minimum.reduce([f - gap, r - gap, x - hinge(z) - gap])


# ---------- кривые каркаса ----------
class Rib:
    def __init__(s, P, r, name, flare=(0, 0), foot=False, link=(True, True), k=.055):
        P = A(P, float)
        t = np.r_[0, np.cumsum(np.linalg.norm(np.diff(P, axis=0), axis=1))]
        n = max(int(t[-1] / .004), 12)
        u = np.linspace(0, t[-1], n)
        c = CubicSpline(t, P) if len(P) > 3 else (lambda q: np.stack([np.interp(q, t, P[:, i]) for i in range(3)], 1))
        s.P, s.L = c(u), t[-1]
        r = np.interp(u, np.linspace(0, t[-1], len(np.atleast_1d(r))), np.atleast_1d(r)) if np.ndim(r) else np.full(n, r)
        r = gaussian_filter(r, n / 14, mode='nearest')
        s.r = r * (1 + flare[0] * np.exp(-u / .07) + flare[1] * np.exp(-(t[-1] - u) / .07))
        s.name, s.foot, s.link, s.k = name, foot, link, k
        s.tree = cKDTree(s.P)


def hoop(C, zc, off, v0=.02, n=60):
    """Полудуга от борта до оси по линии z=zc(y)."""
    th = np.linspace(np.arcsin(v0), np.pi / 2, n)
    z = np.full(n, zc(1.1))
    for _ in range(60):
        P = C.at(z, th)
        z = .5 * z + .5 * zc(P[:, 1])
    P = C.at(z, th)
    return P - C.normal(P) * (off(P)[:, None] if callable(off) else off)


def inset(C, P, off):
    return P - C.normal(P) * off


thin = lambda P, k, a=0: P[np.round(np.linspace(a, len(P) - 1, k)).astype(int)]


def ribs(C):
    R = []
    fr = hoop(C, lambda y: zfront(y) + .055, .019)
    mn = hoop(C, zmain, lambda P: .040 + .034 * step(.055, .15, P[:, 0]))
    rr = hoop(C, lambda y: zrear(y) - .045, .016)
    f = lambda h, y: h[np.argmin(np.abs(h[:, 1] - y))]
    # дуги с ногами, ноги уходят под кузов к раме
    R.append(Rib(np.vstack([[[.835, .30, 1.10], [.775, .600, 1.170], [.700, .690, 1.172]], thin(fr, 14, 7)]), [.035, .033, .030, .031, .033, .033], 'front', (.5, 0), True, (False, False)))
    R.append(Rib(np.vstack([[[.895, .30, -.30], [.822, .590, -.31], [.757, .690, -.315]], thin(mn, 14, 6)]), [.037, .035, .030, .029, .031, .033], 'main', (.5, 0), True, (False, False)))
    R.append(Rib(np.vstack([[[.800, .30, -1.30], [.735, .625, -1.375], [.668, .725, -1.395]], thin(rr, 14, 7)]), [.029, .027, .023, .023, .025, .026], 'rear', (.5, 0), True, (False, False)))
    # хребет: два рельса, спереди и сзади расходятся вилкой
    z = np.linspace(zfront(1.38) + .02, zrear(1.41) - .03, 40)
    x = np.maximum(hinge(z) - .034, .046)
    R.append(Rib(inset(C, C.roof(z, x), .013), [.026, .025, .026, .026, .026, .024, .023], 'spine', (.55, .55)))
    # передняя ветвь: треугольная форточка вместо одной толстой стойки
    a = f(fr, 1.02)
    zz = np.linspace(a[2], 1.60, 9)
    v = np.interp(zz, [a[2], 1.05, 1.32, 1.60], [(a[1] - C.y0(a[2])) / C.h(a[2]), .36, .17, .05])
    R.append(Rib(np.vstack([inset(C, C.side(zz, v), .012), [[.545, .60, 1.66]]]), [.022, .0185, .0175, .019, .024], 'visor', (.12, .4), True, (True, False)))
    # задние подкосы под обтекателем
    zz = np.linspace(rr[-1][2] - .01, -1.72, 9)
    R.append(Rib(np.vstack([inset(C, C.roof(zz, np.linspace(.125, .225, 9)), .036), [[.33, .72, -1.80], [.46, .60, -1.74]]]), [.020, .017, .016, .018, .022], 'stay', (.6, .4), True, (True, False)))
    b = f(rr, 1.06)
    R.append(Rib([b, [.565, .93, -1.40], [.520, .79, -1.56], [.500, .62, -1.69]], [.018, .015, .016, .021], 'root', (.7, .4), True, (True, False)))
    # раскос главной дуги к полу впереди
    m = np.array([.757, .690, -.315])
    R.append(Rib([m, [.795, .60, -.42], [.828, .50, -.53], [.862, .38, -.64]], [.022, .019, .019, .023], 'brace', (.7, .4), True, (True, False)))
    return R


def door_ribs(C):
    """Рамка двери с продольным брусом: в закрытом положении защёлкивается между дугами."""
    R = []
    g = .020
    fr = hoop(C, lambda y: zfront(y) - g * np.sqrt(1 + (1.36 * spd(y - .77) - .04) ** 2), .010, .03)
    rr = hoop(C, lambda y: zrear(y) + g, .010, .03)
    cut = lambda P: P[P[:, 0] > hinge(P[:, 2]) + .016]
    fr, rr = cut(fr), cut(rr)
    R.append(Rib(thin(fr, 14), .0115, 'df', link=(False, False), k=.03))
    R.append(Rib(thin(rr, 14), .0125, 'dr', link=(False, False), k=.03))
    z = np.linspace(fr[-1][2], rr[-1][2], 40)
    R.append(Rib(inset(C, C.roof(z, hinge(z) + g), .010), .0115, 'dh', link=(False, False), k=.03))
    z = np.linspace(fr[0][2], rr[0][2], 40)
    R.append(Rib(inset(C, C.side(z, np.full(40, .035)), .010), .0135, 'db', link=(False, False), k=.03))
    # продольный брус отделяет боковое окно от стекла крыши
    a, b = fr[np.argmin(np.abs(fr[:, 1] - 1.235))], rr[np.argmin(np.abs(rr[:, 1] - 1.225))]
    a, b = a - [0, 0, .004], b + [0, 0, .004]              # до дуг остаётся зазор, держат выдвижные штыри
    z = np.linspace(a[2], b[2], 28)
    va, vb = [(q[1] - C.y0(q[2])) / C.h(q[2]) for q in (a, b)]
    v = np.interp(z, [b[2], -.75, -.2, .15, a[2]], [vb, .755, .775, .785, va])
    R.append(Rib(inset(C, C.side(z, v), .012), [.0175, .0165, .0165, .0165, .0175], 'cant', (0, 0), k=.03))
    C.cantv = lambda q: np.interp(q, z[::-1], v[::-1])
    return R


def field(C, R, outer, sym=True, keep=False):
    """Гладкое объединение стержней. outer: насколько рёбра выступают над стеклом."""
    allp = np.vstack([r.P for r in R])
    near = cKDTree(allp)

    def fn(p):
        q = np.c_[np.abs(p[:, 0]), p[:, 1:]] if sym else p
        out = np.full(len(p), .12)
        i = np.flatnonzero(near.query(q, distance_upper_bound=.13)[0] < .13)
        if not len(i):
            return out
        q = q[i]
        d = np.full(len(q), .12)
        for r in R:
            a, j = r.tree.query(q, distance_upper_bound=.17)
            ok = np.isfinite(a)
            v = np.full(len(q), .17)
            v[ok] = a[ok] - r.r[j[ok]]
            d = smin(d, v, r.k)
        e = np.flatnonzero((d < .03) & (q[:, 1] > .80))      # срезаем заподлицо со стеклом
        if len(e) and outer is not None:
            d[e] = smax(d[e], C.sd(q[e]) - outer, .016)
        if keep:                                             # место под дверь: каркас отступает от неё с запасом
            e = np.flatnonzero((d < .05) & (q[:, 1] > .74))
            if len(e):
                d[e] = smax(d[e], np.minimum(door(q[e], 1, -.009), C.sd(q[e]) + .029), .008)
        out[i] = d
        return out
    return fn


# ---------- балочный расчёт ----------
def frame3d(X, el, fix_, loads, E, nu):
    """Линейная пространственная рама. el: (i, j, R, t). Возвращает перемещения и напряжения в узлах."""
    n = len(X)
    from scipy.sparse import coo_matrix
    from scipy.sparse.linalg import splu
    G = E / 2 / (1 + nu)
    I_, J_, S_ = [], [], []
    data = []
    for i, j, R, t in el:
        d = X[j] - X[i]
        L = np.linalg.norm(d)
        ex = d / L
        h = A([0, 1., 0]) if abs(ex[1]) < .9 else A([1., 0, 0])
        ez = np.cross(ex, h)
        ez /= np.linalg.norm(ez)
        ey = np.cross(ez, ex)
        r = max(R - t, 0)
        Ar, I, Jp = np.pi * (R ** 2 - r ** 2), np.pi / 4 * (R ** 4 - r ** 4), np.pi / 2 * (R ** 4 - r ** 4)
        k = np.zeros((12, 12))
        a = E * Ar / L
        k[0, 0] = k[6, 6] = a; k[0, 6] = k[6, 0] = -a
        g = G * Jp / L
        k[3, 3] = k[9, 9] = g; k[3, 9] = k[9, 3] = -g
        b = E * I
        for (u, th, sg) in ((1, 5, 1), (2, 4, -1)):
            p, q, o, w = u, th, u + 6, th + 6
            k[p, p] = k[o, o] = 12 * b / L ** 3; k[p, o] = k[o, p] = -12 * b / L ** 3
            k[q, q] = k[w, w] = 4 * b / L; k[q, w] = k[w, q] = 2 * b / L
            c = sg * 6 * b / L ** 2
            k[p, q] = k[q, p] = k[p, w] = k[w, p] = c
            k[o, q] = k[q, o] = k[o, w] = k[w, o] = -c
        T = np.zeros((12, 12))
        for m in range(4):
            T[3 * m:3 * m + 3, 3 * m:3 * m + 3] = np.stack([ex, ey, ez])
        K = T.T @ k @ T
        ix = np.r_[np.arange(6) + 6 * i, np.arange(6) + 6 * j]
        a_, b_ = np.meshgrid(ix, ix, indexing='ij')
        I_.append(a_.ravel()), J_.append(b_.ravel()), S_.append(K.ravel())
        data.append((ix, k @ T, Ar, I, Jp, R))
    K = coo_matrix((np.concatenate(S_), (np.concatenate(I_), np.concatenate(J_))), shape=(6 * n, 6 * n)).tocsc()
    free = np.setdiff1d(np.arange(6 * n), np.concatenate([np.arange(6) + 6 * k for k in fix_]))
    lu = splu(K[free][:, free])
    out = []
    for F in loads:
        u = np.zeros(6 * n)
        u[free] = lu.solve(F.ravel()[free])
        st = np.zeros(n)
        for (i, j, _, _), (ix, kT, Ar, I, Jp, R) in zip(el, data):
            q = kT @ u[ix]
            for nd, o in ((i, 0), (j, 6)):
                ax = abs(q[o]) / Ar + np.hypot(q[o + 4], q[o + 5]) * R / I
                sh = abs(q[o + 3]) * R / Jp + 2 * np.hypot(q[o + 1], q[o + 2]) / Ar
                st[nd] = max(st[nd], np.sqrt(ax ** 2 + 3 * sh ** 2))
        out.append((u.reshape(n, 6)[:, :3], st))
    return out


TI = dict(E=114e9, nu=.34, rho=4430, fy=880e6)             # Ti-6Al-4V, отожжённый


def analyse(R, mass=1500, wall=.0040):
    X, el, fixd, own = [], [], [], []
    tag = {}
    for si in (1, -1):
        for r in R:
            k = max(int(r.L / .035), 4)
            ix = np.round(np.linspace(0, len(r.P) - 1, k + 1)).astype(int)
            P, rr = r.P[ix] * [si, 1, 1], r.r[ix]
            if r.name in ('front', 'main', 'rear'):
                P[-1, 0] = 0
            a = len(X)
            X += list(P)
            own += [(r.name, si)] * len(P)
            el += [(a + i, a + i + 1, (rr[i] + rr[i + 1]) / 2 * .93, wall) for i in range(k)]
            tag[(r.name, si)] = list(range(a, a + len(P)))
            if r.foot:
                fixd.append(a if r.name in ('front', 'main', 'rear') else a + k)
    X = A(X)
    nm = [o[0] + str(o[1]) for o in own]
    names = A(nm)
    # сращивание узлов
    for r in R:
        for si in (1, -1):
            for e, on in zip((0, -1), r.link):
                if not on:
                    continue
                i = tag[(r.name, si)][e]
                oth = np.flatnonzero((names != nm[i]) & (X[:, 0] * si > -.02))
                d = np.linalg.norm(X[oth] - X[i], axis=1)
                for j in np.argsort(d)[:2]:
                    if d[j] < .12:
                        el.append((i, oth[j], .034, .006))
    for a in ('front', 'main', 'rear'):                    # левая и правая половины дуг
        i, j = tag[(a, 1)][-1], tag[(a, -1)][-1]
        el = [(i if p == j else p, i if q == j else q, r, t) for p, q, r, t in el]
    L_, R_ = tag[('spine', 1)], tag[('spine', -1)]         # перемычка хребта
    for i, j in zip(L_, R_):
        if X[i, 0] < .075:
            el.append((i, j, .022, wall))
    for h in ('main',):                                    # хребет лежит на главной дуге
        for si in (1, -1):
            t = A(tag[('spine', si)])
            m = A(tag[(h, si)])
            d = np.linalg.norm(X[t][:, None] - X[m][None], axis=2)
            i, j = np.unravel_index(d.argmin(), d.shape)
            el.append((t[i], m[j], .034, .006))
    used = np.unique([e[:2] for e in el])
    rm = -np.ones(len(X), int)
    rm[used] = np.arange(len(used))
    el = [(rm[a], rm[b], r, t) for a, b, r, t in el]
    fixd = [rm[k] for k in fixd]
    tag = {k: [rm[i] for i in v if rm[i] >= 0] for k, v in tag.items()}
    X = X[used]
    n = len(X)

    def spread(ids, F):
        M = np.zeros((n, 6))
        M[ids, :3] = A(F) / len(ids)
        return M
    top = lambda h, lim: [i for s in (1, -1) for i in tag[(h, s)] if abs(X[i, 0]) < lim]
    top = (lambda q: lambda h, lim: sorted(set(q(h, lim))))(top)
    cr, cp = np.radians(25), np.radians(5)
    down = A([-np.sin(cr) * np.cos(cp), -np.cos(cr) * np.cos(cp), -np.sin(cp)])
    fl = [i for i in tag[('front', 1)] if .28 < X[i, 0] < .56 and X[i, 1] > 1.15]
    ml = [i for i in tag[('main', 1)] if .60 < X[i, 1] - 0 < 1.08]
    cases = [('Сверху на главную дугу', '7,5 массы', spread(top('main', .42), [0, -75 * mass, 0]), 50, 'main'),
             ('На угол передней дуги', '3,5 массы', spread(fl, down * 35 * mass), 100, 'front'),
             ('Сбоку в стойку', '3,5 массы', spread(ml, [-35 * mass, 0, 0]), 50, 'main')]
    res = frame3d(X, el, fixd, [c[2] for c in cases], TI['E'], TI['nu'])
    m = sum(np.pi * (r ** 2 - max(r - t, 0) ** 2) * np.linalg.norm(X[a] - X[b]) for a, b, r, t in el) * TI['rho']
    out = []
    ut = np.zeros(n)
    core = A([i for v in tag.values() for i in v])
    for (nm_, ld, _, lim, _), (u, st) in zip(cases, res):
        d = np.linalg.norm(u, axis=1)[core].max() * 1000
        w = core[st[core].argmax()]
        print('  расчёт', nm_, ld, 'прогиб %.1f мм (предел %d), напряжение %.0f МПа' % (d, lim, st[core].max() / 1e6), X[w].round(2), [k for k, v in tag.items() if w in v][:1])
        out.append(dict(name=nm_, load=ld, mm=round(float(d), 1), lim=lim, mpa=int(round(st[core].max() / 1e6))))
        ut = np.maximum(ut, st / TI['fy'])
    print('  масса каркаса %.1f кг, узлов %d, стержней %d' % (m, n, len(el)))
    return dict(cases=out, mass=mass, kg=round(float(m), 1), fy=880, wall=wall * 1000), X, ut
