"""AERION GT, собственная модель. Нос смотрит в +Z, левый борт +X, высота Y. Метры."""
import os, sys, json
from kit import *
from scipy.interpolate import interp1d
from skimage.measure import find_contours
from matplotlib.path import Path as MP

FAST = '--fast' in sys.argv
RX, RZF, RZR, RD = 1.07, 1.97, -2.0, .535

# ---------- контур в плане ----------
arcF = [(1.07 + .84 * np.sin(a), RZF + .84 * np.cos(a)) for a in np.radians([22, 45, 68, 90, 112, 132])]
arcR = [(1.07 + .84 * np.sin(a), RZR - .84 * np.cos(a)) for a in np.radians([132, 112, 90, 68, 45, 22])]
half = [(0, 2.925), (.36, 2.915), (.78, 2.87)] + arcF + [(1.40, .98), (1.20, .55), (1.105, .05), (1.13, -.45), (1.36, -.98)] + arcR + [(.80, -2.875), (.36, -2.915), (0, -2.925)]
H_ = A(half)
loop = np.vstack([H_, (H_ * [-1, 1])[1:-1][::-1]])
t = np.r_[0, np.cumsum(np.linalg.norm(np.diff(np.vstack([loop, loop[:1]]), axis=0), axis=1) ** .7)]
OUT = CubicSpline(t, np.vstack([loop, loop[:1]]), bc_type='periodic')(np.linspace(0, t[-1], 2401)[:-1])


class Plan:
    """Гладкое поле расстояния до контура: >0 внутри."""

    def __init__(s, poly, ext=(2.3, 3.4), h=.01, blur=1.2):
        s.h, s.ext = h, ext
        x = np.arange(-ext[0], ext[0] + h, h)
        z = np.arange(-ext[1], ext[1] + h, h)
        X, Z = np.meshgrid(x, z, indexing='ij')
        P = np.stack([X, Z], -1).reshape(-1, 2)
        d = cKDTree(resample(poly, 9000)).query(P)[0]
        d[~MP(poly).contains_points(P)] *= -1
        s.g = gaussian_filter(d.reshape(X.shape), blur)

    def __call__(s, x, z):
        return map_coordinates(s.g, [(x + s.ext[0]) / s.h, (z + s.ext[1]) / s.h], order=3, mode='nearest')

    def contour(s, lev):
        c = max(find_contours(s.g, lev), key=len) * s.h - A(s.ext)
        return c[:-1]


def resample(p, n):
    q = np.vstack([p, p[:1]])
    t = np.r_[0, np.cumsum(np.linalg.norm(np.diff(q, axis=0), axis=1))]
    u = np.linspace(0, t[-1], n + 1)[:-1]
    return np.stack([np.interp(u, t, q[:, i]) for i in range(2)], 1)


plan = Plan(OUT)
belt = lambda z: .445 - .024 * z                       # линия света по борту


def deck(x, z):
    """Высота верхней палубы без скруглений."""
    ax = np.abs(x)
    h = .765 - .016 * z + .030 * np.exp(-((z + 2.0) / .8) ** 2)
    h -= .10 * step(1.8, 2.95, z) * step(1.3, .2, ax) + .03 * step(2.1, 2.9, z)  # нос опускается к фаре
    line = .60 - .30 * step(1.2, 2.85, z)               # рёбра капота сходятся к носу
    h += .030 * np.exp(-(np.sqrt((ax - line) ** 2 + .030 ** 2) - .030) / .085) * step(1.15, 1.6, z) * step(2.95, 2.5, z)
    h -= .020 * np.exp(-(ax / .22) ** 2) * step(1.5, 2.2, z)
    line = .52 - .10 * step(-1.4, -2.8, z)              # рёбра кормы
    h += .026 * np.exp(-(np.sqrt((ax - line) ** 2 + .030 ** 2) - .030) / .08) * step(-1.6, -2.0, z)
    h += .040 * step(-2.60, -2.9, z) * step(1.0, .5, ax)  # утиный хвост
    return h


def widths(x, z):
    nose = step(1.9, 2.9, z) * step(1.15, .5, np.abs(x))
    tail = step(-2.3, -2.9, z) * step(1.1, .5, np.abs(x))
    return .40 + .42 * nose - .06 * tail


def section(d, y, yb, top, low, w, w2, p=2.25, q=2.0):
    up = y > yb
    a = np.maximum(np.where(up, (w - d) / w, (w2 - d) / w2), 0)
    u = np.where(up, (y - yb) / (top - yb), (yb - y) / (yb - low))
    e = np.where(up, p, q)
    return (a ** e + np.maximum(u, 0) ** e) ** (1 / e) - 1


def ring(p):
    ax = np.abs(p[:, 0])
    z = p[:, 2]
    return np.minimum(np.hypot(ax - RX, z - RZF), np.hypot(ax - RX, z - RZR))


def hull(p):
    x, y, z = p.T
    d = plan(x, z)
    yb = belt(z)
    waist = np.exp(-(z / .95) ** 4)
    f = section(d, y, yb, deck(x, z), yb - .16 - .03 * waist, widths(x, z), .20 + .10 * waist) * .32
    return smax(f, RD - ring(p), .13)


def hull_top(x, z):
    d = np.maximum(plan(x, z), 0)
    w, yb = widths(x, z), belt(z)
    a = np.clip((w - d) / w, 0, 1)
    return yb + (deck(x, z) - yb) * (1 - a ** 2.25) ** (1 / 2.25)


def under(p):
    x, y, z = p.T
    waist = np.exp(-(z / 1.0) ** 4)
    d = plan(x, z) - .10 - .10 * waist
    f = section(d, y, np.full_like(y, .31), .46, .118, .10, .20, 2, 2.4) * .16
    return smax(f, RD + .012 - ring(p), .05)


# ---------- фонарь кабины и каркас безопасности: cage.py ----------
from cage import *
CP = Canopy(hull_top)
CAN = Plan(CP.outline(), blur=1.)
wat = lambda z: CP.w(z)


def rrect(x, z, cx, cz_, hx, hz, r):
    qx, qz = np.abs(x - cx) - hx + r, np.abs(z - cz_) - hz + r
    return np.hypot(np.maximum(qx, 0), np.maximum(qz, 0)) + np.minimum(np.maximum(qx, qz), 0) - r


def loops(m):
    e = boundary(m)
    nx = {}
    for a, b in e:
        nx.setdefault(int(a), []).append(int(b))
    seen, out = set(), []
    for s in list(nx):
        if s in seen:
            continue
        L, c = [s], s
        seen.add(s)
        while nx.get(c):
            c = nx[c].pop()
            if c in seen:
                break
            seen.add(c)
            L.append(c)
        if len(L) > 6:
            out.append(L)
    return out


def trim(m, w=.013, h=.008, lift=.002, step_=.03):
    """Окантовка по кромке листа."""
    r = []
    for L in loops(m):
        P, N = m.V[L], m.N[L]
        P2 = np.vstack([P, P[:1]])
        t = np.r_[0, np.cumsum(np.linalg.norm(np.diff(P2, axis=0), axis=1))]
        k = max(24, int(t[-1] / step_))
        u = np.linspace(0, t[-1], k + 1)[:-1]
        f = lambda Q: np.stack([np.interp(u, t, np.r_[Q[:, i], Q[0, i]]) for i in range(3)], 1)
        Pq, Nq = f(P), norm(f(N))
        for _ in range(2):
            Pq = (np.roll(Pq, 1, 0) + 2 * Pq + np.roll(Pq, -1, 0)) / 4
        r.append(sweep(Pq + Nq * lift, circ(w, 6, h), up=Nq, closed=True))
    return join(r)


parts = {}      # имя -> [(Mesh, материал)]
def put(n, m, mat):
    parts.setdefault(n, []).append((m, mat))


cell = .034 if FAST else .021
print('hull', flush=True)
H = field_mesh(hull, [0, .24, -3.0], [2.0, .90, 3.0], cell, .75 if FAST else .36, mirror=True)
print(len(H.F))
Hb = belt
G = .013
upper = clip(H, lambda V: V[:, 1] - Hb(V[:, 2]) - G)
upper = clip(upper, lambda V: ring(V) - RD - .008)
upper = clip(upper, lambda V: -CAN(V[:, 0], V[:, 2]) + .006)
lower = clip(clip(H, lambda V: Hb(V[:, 2]) - G - V[:, 1]), lambda V: ring(V) - RD - .03)
lower = clip(lower, lambda V: plan(V[:, 0], V[:, 2]) * -1 + .19)
g = .0035
hatchF = lambda V: rrect(V[:, 0], V[:, 2], 0, 2.24, .235, .185, .07)
hatchR = lambda V: rrect(V[:, 0], V[:, 2], 0, -2.515, .25, .135, .06)
GD = .0066                                                # шов двери: после отбортовки остаётся около 6 мм
isdoor = lambda V: np.maximum(door(V, 1), door(V, -1))
fixed = clip(upper, lambda V: -isdoor(V) - GD)
nose = clip(fixed, lambda V: V[:, 2])
rear = clip(fixed, lambda V: -V[:, 2])
for nm, m, ht in (('nose', nose, hatchF), ('tail', rear, hatchR)):
    a, b = panel(clip(m, lambda V: ht(V) - g))
    put(nm, a, 'Paint'), put(nm, b, 'Inner')
    a, b = panel(clip(m, lambda V: -ht(V) - g))
    put('hatchF' if nm == 'nose' else 'hatchR', a, 'Paint'), put('hatchF' if nm == 'nose' else 'hatchR', b, 'Inner')
a, b = panel(lower, .018)
put('lip', a, 'Paint')
print('canopy', flush=True)
C = CP.mesh(70, 48) if FAST else CP.mesh(150, 96)
above = lambda V: V[:, 1] - hull_top(np.abs(V[:, 0]), V[:, 2]) + .010
C = clip(C, above)
WIN = lambda V: rrect(np.abs(V[:, 0]) / (1 + .45 * (V[:, 2] + 1.55)), V[:, 2], .152, -1.545, .118, .275, .085)   # заднее окно, две створки
LOU = lambda V: rrect(V[:, 0] / (1 + .5 * (V[:, 2] + 2.06)), V[:, 2], 0, -2.075, .165, .118, .055)
back_ = lambda V: zrear(V[:, 1]) - .036 - V[:, 2]
DR = door_ribs(CP)
zz = np.linspace(-1.14, .30, 200)                         # ось петель выше самой высокой точки кромки: дверь сразу уходит от хребта
AXH = A([.084, float(CP.roof(zz, hinge(zz) + .004)[:, 1].max()) + .016])
print('ось петель', AXH.round(4))
vof = lambda V: (V[:, 1] + CP.dip(V[:, 0], V[:, 2]) - CP.y0(V[:, 2])) / CP.h(V[:, 2])
def low(V):                                               # боковое стекло лежит внутри рамки, не под рёбрами, иначе его не сбросить
    s_ = np.linalg.norm(CP.side(V[:, 2], np.clip(vof(V), 0, .97) + .02) - CP.side(V[:, 2], np.clip(vof(V), 0, .97)), axis=1) / .02
    return np.minimum.reduce([(CP.cantv(V[:, 2]) - vof(V)) * s_ - .0205, door(V, 1, .0350), (vof(V) - .035) * s_ - .0170])
for nm, s in (('doorL', 1), ('doorR', -1)):
    a, b = panel(clip(upper, lambda V: door(V, s, GD)), .012)
    put(nm, a, 'Paint'), put(nm, b, 'Inner')
    gl = clip(C, lambda V: door(V, s, GD - .001))
    put(nm, clip(gl, lambda V: (vof(V) - CP.cantv(V[:, 2]))), 'Glass')
    if s > 0:
        pn = clip(gl, low)
        put('pane', pn, 'Glass')
        put('pane', trim(pn, .0030, .0025, -.001), 'Cord')  # отрывной шнур по периметру
    # обшивка с вырезом под стойку, подсветка
    for z0, z1 in ((-.205, .97), (-1.14, -.425)):
        zz = np.linspace(z0, z1, 26)
        xx, yy = s * (wat(zz) - .034), CP.y0(zz) + .030
        put(nm, sweep(np.stack([xx, yy, zz], 1), circ(.017, 12, .019), closed=False), 'Leather')
        put(nm, sweep(np.stack([xx - s * .014, yy - .013, zz], 1), circ(.0035, 6)), 'Glow')
    hz = np.linspace(.50, .68, 8)                       # ручка
    hx = wat(hz) + .17
    put(nm, sweep(np.stack([s * hx, hull_top(hx, hz) + .004, hz], 1), circ(.011, 8, .006)), 'Chrome')
    for z in (-.18, -.80):                               # петли: ушко на двери
        x1 = hinge(A([z]))[0] + .034
        p1 = CP.roof(A([z]), A([x1]))[0]
        put(nm, sweep(A([[s * AXH[0], AXH[1], z], [s * (AXH[0] * .5 + x1 * .5), AXH[1] - .001, z], [s * x1, p1[1] + .001, z]]), circ(.016, 10, .006), up=(0, 1, 0)), 'Cage')
        put(nm, lathe([(0, -.022), (.0105, -.022), (.0115, -.020), (.0115, .020), (.0105, .022), (0, .022)], 18).rot('x', np.pi / 2).move([s * AXH[0], AXH[1], z]), 'Cage')
# неподвижное остекление: козырёк спереди и окно в корме
cf = clip(C, lambda V: np.minimum(-isdoor(V) - GD + .001, V[:, 2] - (zrear(V[:, 1]) - .036)))
put('canopy', cf, 'Glass')
zz = np.r_[np.linspace(1.16, 1.90, 40), 1.95, 1.968]
P = np.stack([wat(zz), CP.y0(zz) + .006, zz], 1)
P = np.vstack([P, P[::-1] * [-1, 1, 1]])
put('canopy', sweep(P, circ(.011, 8, .008)), 'Gloss')
fa = clip(C, back_)
fw = clip(clip(fa, lambda V: WIN(V) - .004), lambda V: LOU(V) - .003)
a, b = panel(fw, .016)
put('fairing', a, 'Paint'), put('fairing', b, 'Inner')
gw = clip(fa, lambda V: -WIN(V) - .001)
gw.V -= gw.N * .004
put('fairing', gw, 'Glass'), put('fairing', trim(gw, .009, .006, .001), 'Gloss')
lw = clip(fa, lambda V: -LOU(V) - .001)
lw.V -= lw.N * .030
put('fairing', lw, 'Dark')
for k in range(6):                                        # жабры вентиляции
    z = -1.985 - k * .037
    x = np.linspace(-1, 1, 15) * (.150 - .006 * k)
    P = CP.roof(np.full(15, z), x)
    N = CP.normal(P)
    put('fairing', sweep(P - N * .010, A([(-.017, -.007), (.017, .008), (.017, .011), (-.017, -.004)]), up=N), 'Carbon')
tl = CP.tail(48 if FAST else 84)
tl = clip(tl, lambda V: V[:, 1] - hull_top(np.abs(V[:, 0]), V[:, 2]) + .004)
put('fairing', tl, 'Carbon')
q = np.linspace(.10, np.pi - .10, 60)
e_ = CP.at(np.full(60, CP.Z1), q)
c_ = A([0, e_[:, 1].min(), CP.Z1])
P = c_ + (e_ - c_) * [.86, .84, 1] + [0, 0, -.022]
put('fairing', sweep(P, circ(.0055, 6), up=(0, 0, -1)), 'LampRear')

print('cage', flush=True)
RB = ribs(CP)
cage_info, CX, CU = analyse(RB)
cc_ = .017 if FAST else .0072
K_ = field_mesh(field(CP, RB, .0045, keep=True), [0, .27, -1.88], [.99, 1.50, 1.74], cc_, .5 if FAST else .17, mirror=True)
put('cage', K_, 'Cage')
dm = field_mesh(field(CP, DR[4:], .0050, False), [0, .68, -1.42], [.84, 1.50, 1.18], .017 if FAST else .0065, .5 if FAST else .20)
put('doorL', dm, 'Cage'), put('doorR', dm.scale([-1, 1, 1]), 'Cage')
for r_ in DR[:4]:                                         # тонкая рамка двери по кромкам стекла
    P = thin(r_.P, 34)
    m = sweep(P, circ(.0125, 10, .0105), up=CP.normal(P))
    put('doorL', m, 'Gloss'), put('doorR', m.scale([-1, 1, 1]), 'Gloss')
cr = DR[4].P                                              # штыри: выдвигаются из торцов балки в гнёзда дуг
for nm, e, sg in (('pinA', cr[0], 1), ('pinB', cr[-1], -1)):
    m = lathe([(0, 0), (.0075, 0), (.0075, .040), (.0055, .045), (0, .045)], 16).rot('x', np.pi / 2 * sg)
    put(nm, m.move(e - [0, 0, sg * .004]), 'Chrome')
for z in (-.18, -.80):                                    # петли: вилка на хребте
    for dz in (-.031, .031):
        for s in (1, -1):
            put('cage', lathe([(0, -.0075), (.0105, -.0075), (.0115, -.006), (.0115, .006), (.0105, .0075), (0, .0075)], 18).rot('x', np.pi / 2).move([s * AXH[0], AXH[1], z + dz]), 'Suede')
            q0 = CP.roof(A([z]), A([.050]))[0]
            put('cage', sweep(A([[s * .048, q0[1] - .006, z + dz], [s * .070, AXH[1] - .004, z + dz], [s * AXH[0], AXH[1], z + dz]]), circ(.0065, 8, .007), up=(0, 0, 1)), 'Suede')
mh = RB[1]                                                # мягкие накладки у голов
k = (mh.P[:, 1] > 1.02) & (mh.P[:, 0] > .13)
P = mh.P[k][::8] - CP.normal(mh.P[k][::8]) * .030
pad = sweep(P, circ(.030, 12, .013), up=CP.normal(P))
put('cage', pad + pad.scale([-1, 1, 1]), 'Suede')
zz = np.linspace(.18, -.72, 24)                            # свет вдоль хребта
P = CP.roof(zz, zz * 0) - [0, .046, 0]
put('cage', sweep(P, circ(.005, 6)), 'Glow')
hy = float(CP.roof(A([.10]), A([0.]))[0, 1]) - .060         # общая рукоять куполов, дотягиваются оба передних
put('cage', box(.040, .030, .080, .010).move([0, hy + .012, .10]), 'Dark')
put('cage', tube([[-.062, hy - .020, .10], [-.050, hy - .042, .10], [0, hy - .050, .10], [.050, hy - .042, .10], [.062, hy - .020, .10]], .0085, 10, 24), 'Signal')
put('cage', tube([[0, hy + .01, .10], [0, hy - .048, .10]], .006, 8, 0), 'Chrome')

print('under', flush=True)
U = field_mesh(under, [0, .08, -3.0], [2.0, .5, 3.0], cell * 1.25, .6 if FAST else .22, mirror=True)
U = clip(U, lambda V: .405 - V[:, 1])
def slot(V):
    r = np.full(len(V), 9.)
    for sx in (1, -1):
        for sz in (1, -1):
            dx, dz = (V[:, 0] * sx - .44), (V[:, 2] * sz - 1.21)
            c_, s_ = np.cos(np.radians(35)), np.sin(np.radians(35))
            r = np.minimum(r, rrect(dx * c_ - dz * s_, dx * s_ + dz * c_, 0, .135, .047, .172, .012))
    return np.where(V[:, 1] < .22, r, 9.)
U = clip(U, slot)
put('under', U, 'Dark')
put('under', panel(U, .02, .3)[1], 'Inner')


def plate(lev, y0, y1, w, waist, n=360):
    c = resample(plan.contour(.02), n)
    e = 1e-3
    gx = (plan(c[:, 0] + e, c[:, 1]) - plan(c[:, 0] - e, c[:, 1])) / (2 * e)
    gz = (plan(c[:, 0], c[:, 1] + e) - plan(c[:, 0], c[:, 1] - e)) / (2 * e)
    n2 = norm(np.stack([gx, gz], 1))
    off = lev + waist * np.exp(-(c[:, 1] / 1.0) ** 4) - .02
    ym = (y0 + y1) / 2
    hh = (y1 - y0) / 2
    prof = [(w, y1), (.03, y1)] + [(.012 - .012 * np.cos(q) + .0, ym + hh * np.sin(q)) for q in np.linspace(np.pi / 2, -np.pi / 2, 7)] + [(.03, y0), (w, y0)]
    rows = [np.stack([c[:, 0] + n2[:, 0] * (off + a), np.full(n, b), c[:, 1] + n2[:, 1] * (off + a)], 1) for a, b in prof]
    V = np.stack(rows)
    d1 = np.roll(V, -1, 1) - np.roll(V, 1, 1)
    d0 = np.gradient(V, axis=0)
    N = norm(np.cross(d1, d0))
    N[0] = N[1] = [0, 1, 0]
    N[-1] = N[-2] = [0, -1, 0]
    mid = N[5]
    if (mid[:, 0] * n2[:, 0] + mid[:, 2] * n2[:, 1]).mean() > 0:
        N[2:-2] *= -1
    k = len(prof)
    i = (np.arange(k - 1)[:, None] * n + np.arange(n)[None]).ravel()
    j = (np.arange(k - 1)[:, None] * n + (np.arange(n)[None] + 1) % n).ravel()
    return fix(Mesh(V.reshape(-1, 3), N.reshape(-1, 3), np.vstack([np.stack([i, j, j + n], 1), np.stack([i, j + n, i + n], 1)])))


put('splitter', clip(plate(.070, .098, .118, .22, .11), lambda V: ring(V) - RD - .02), 'Carbon')

# ---------- свет по контуру ----------
NC = 420
c = resample(plan.contour(.013), NC)
if c[np.argmax(c[:, 1])][0] > 5:
    pass


def arc(pred, w=.010, h=.011, dy=0., inset=0.):
    k = pred(c)
    # непрерывные участки
    s = np.flatnonzero(k & ~np.roll(k, 1))
    r = []
    if k.all():
        s = [0]
    for a in s:
        idx = []
        i = a
        while k[i % NC] and len(idx) < NC:
            idx.append(i % NC)
            i += 1
        q = c[idx]
        if len(q) < 5:
            continue
        P = np.stack([q[:, 0], belt(q[:, 1]) + dy, q[:, 1]], 1)
        if inset:
            e = 1e-3
            nn_ = norm(np.stack([(plan(q[:, 0] + e, q[:, 1]) - plan(q[:, 0] - e, q[:, 1])), (plan(q[:, 0], q[:, 1] + e) - plan(q[:, 0], q[:, 1] - e))], 1))
            P[:, 0] += nn_[:, 0] * inset
            P[:, 2] += nn_[:, 1] * inset
        r.append(sweep(P, circ(w, 6, h), closed=bool(k.all())))
    return join(r)


ax = lambda q: np.abs(q[:, 0])
put('lights', arc(lambda q: (q[:, 1] > 2.42)), 'LampFront')
put('lights', arc(lambda q: (q[:, 1] < 2.36) & (q[:, 1] > 1.72) & (ax(q) > 1.5)), 'LampTurn')
put('lights', arc(lambda q: (q[:, 1] < -2.40) & (ax(q) > .16)), 'LampRear')
put('lights', arc(lambda q: (q[:, 1] > -2.34) & (q[:, 1] < -1.72) & (ax(q) > 1.5)), 'LampTurn')
put('lights', arc(lambda q: (q[:, 1] < 1.62) & (q[:, 1] > -1.62) & (q[:, 0] > 0), .007, .007), 'Port')
put('lights', arc(lambda q: (q[:, 1] < 1.62) & (q[:, 1] > -1.62) & (q[:, 0] < 0), .007, .007), 'Starboard')
put('lights', arc(lambda q: (ax(q) <= .13) & (q[:, 1] < -2), .010, .010), 'LampTail')
put('lights', arc(lambda q: np.ones(len(q), bool), .006, .016, inset=.022), 'Dark')
q = plan.contour(.035 + .0)
sg = resample(q, 720)
for s in (1, -1):
    k = sg[(np.abs(sg[:, 1]) < 1.2) & (s * sg[:, 0] > 0)]
    k = k[np.argsort(k[:, 1])]
    e = 1e-3
    nn_ = norm(np.stack([(plan(k[:, 0] + e, k[:, 1]) - plan(k[:, 0] - e, k[:, 1])), (plan(k[:, 0], k[:, 1] + e) - plan(k[:, 0], k[:, 1] - e))], 1))
    k = k + nn_ * (.11 * np.exp(-(k[:, 1] / 1.) ** 4) + .031)[:, None]
    put('splitter', sweep(np.stack([k[:, 0], np.full(len(k), .108), k[:, 1]], 1), circ(.0055, 6)), 'Signal')
for s in (1, -1):                                         # фары под световой линией
    for i in range(4):
        a = np.radians(20 + i * 9)
        px, pz = 1.07 + .765 * np.sin(a), RZF + .765 * np.cos(a)
        m = box(.075, .030, .05, .012).rot('y', a)
        put('lights', m.move([s * px, .343, pz]) if s > 0 else m.scale([-1, 1, 1]).move([-px, .343, pz]), 'Chrome')
        m = box(.058, .018, .012, .005).rot('y', a)
        px, pz = px + .026 * np.sin(a), pz + .026 * np.cos(a)
        put('lights', m.move([px, .343, pz]) if s > 0 else m.scale([-1, 1, 1]).move([-px, .343, pz]), 'LampHead')
        for zz_, sg_ in ((RZR, -1),):
            pass
# знак на носу
def mark(sz):
    P = [A([(0, 39), (27, 1), (37, 1), (11, 39)]), A([(30, 39), (41, 24), (51, 39), (64, 39), (41, 8), (19, 39)])]
    P[1] = A([(19, 39), (41, 8), (64, 39), (51, 39), (41, 24), (31, 39)])
    r = []
    for q in P:
        q = (q - [32, 20]) / 64 * sz
        r.append(q)
    return r


def emblem(sz, h, tri):
    r = []
    for q in mark(sz):
        n = len(q)
        F = [(0, 1, 2), (0, 2, 3)] if n == 4 else [(0, 1, 4), (0, 4, 5), (1, 2, 3), (1, 3, 4)]
        top = np.stack([-q[:, 0], np.full(n, h), -q[:, 1]], 1)
        bot = top * [1, 0, 1]
        V, f = [], []
        V += list(top)
        f += F
        for i in range(n):
            j = (i + 1) % n
            b = len(V)
            V += [top[i], top[j], bot[j], bot[i]]
            f += [(b, b + 1, b + 2), (b, b + 2, b + 3)]
        V = A(V)
        m = Mesh(V, np.zeros_like(V), A(f))
        cen = top.mean(0) * [1, .5, 1]
        fl = m.flat()
        out = (fl.N * (fl.V.reshape(-1, 3, 3).mean(1).repeat(3, 0) - cen)).sum(1)
        fl.N[out < 0] *= -1
        fl.N[np.abs(fl.N[:, 1]) > .9] = [0, 1, 0]
        r.append(fix(fl))
    return join(r)


em = emblem(.17, .006, 0).rot('y', np.pi)
pz = 2.60
em.V[:, 1] += hull_top(np.abs(em.V[:, 0]), em.V[:, 2] + pz) - .001
put('nose', em.move([0, 0, pz]), 'Chrome')

# ---------- канал, роторы, двигатель (локально к центру канала) ----------
print('rotor', flush=True)
lipy = .800
duct = lathe([(RD + .012, lipy - .055), (RD + .004, lipy - .058), (RD - .002, .70), (RD - .002, .30), (RD + .012, .16), (RD + .034, .118), (RD + .045, .118), (RD + .045, .40), (RD + .03, .69), (RD + .012, lipy - .055)], 72)
put('duct', duct, 'Carbon')
put('duct', lathe([(RD - .001, .672), (RD - .012, .667), (RD - .012, .655), (RD - .001, .650)], 72), 'Chrome')
for i in range(4):
    a = i * np.pi / 2 + np.pi / 4
    put('duct', lathe([(RD + .001, .712), (RD - .007, .709), (RD - .007, .684), (RD + .001, .681)], 22, (a - .70, a + .70)), 'Ring')
for i in range(5):
    a = i * 2 * np.pi / 5
    q = sweep([[.10, .43, 0], [.30, .42, 0], [RD, .41, 0]], [(-.012, .055), (.010, .045), (.012, -.02), (.004, -.055), (-.006, -.02)], up=(0, 1, 0))
    put('duct', q.rot('y', a), 'Dark')
for k in range(-4, 5):                                     # направляющие струи внизу
    z = k * .108
    L = np.sqrt(max(.52 ** 2 - z * z, .01))
    put('duct', box(2 * L, .052, .008, .003).rot('x', .12 * np.sign(k)).move([0, .165, z]), 'Dark')
def lip_y(z0):
    a = np.linspace(0, 2 * np.pi, 97)[:-1]
    P = np.stack([RX + (RD + .022) * np.cos(a), np.full(96, .9), z0 + (RD + .022) * np.sin(a)], 1)
    lo_, hi_ = np.full(96, .5), np.full(96, .95)
    for _ in range(26):
        m_ = (lo_ + hi_) / 2
        P[:, 1] = m_
        o_ = hull(P) > 0
        hi_ = np.where(o_, m_, hi_)
        lo_ = np.where(o_, lo_, m_)
    return a, hi_


dbase = parts.pop('duct')
for nm, z0 in (('ductF', RZF), ('ductR', RZR)):
    a_, y_ = lip_y(z0)
    print(nm, y_.min().round(3), y_.max().round(3))
    y_ = gaussian_filter(y_, 1.5, mode='wrap') - .006
    for m, mt in dbase:
        m = m.copy()
        an = np.arctan2(m.V[:, 2], m.V[:, 0]) % (2 * np.pi)
        ty = np.interp(an, np.r_[a_, 2 * np.pi], np.r_[y_, y_[0]])
        m.V[:, 1] += (ty - (lipy - .055)) * step(.44, .745, m.V[:, 1]) if False else (ty - (lipy - .055)) * np.clip((m.V[:, 1] - .44) / (.745 - .44), 0, 1)
        put(nm, m, mt)
motor = lathe([(0, .285), (.055, .285), (.085, .305), (.098, .335), (.098, .39), (.104, .392), (.104, .40), (.098, .402), (.098, .43), (.104, .432), (.104, .44), (.098, .442), (.098, .50), (.085, .53), (.03, .535), (0, .535)], 40)
put('motor', motor, 'Metal')
for i in range(24):
    put('motor', box(.012, .10, .006, .002).move([.104, .47, 0]).rot('y', i * np.pi / 12), 'Metal')
put('motor', lathe([(.107, .355), (.110, .358), (.110, .372), (.107, .375)], 40), 'Signal')


def blades(n, r0, r1, c0, c1, b0, b1, sweep_, thick, y, ch=1, nr=13):
    prof = A([(-.5, 0), (-.42, .55), (-.2, 1), (.1, .86), (.35, .42), (.5, 0), (.35, -.10), (.1, -.05), (-.2, -.10), (-.42, -.35)])
    r = np.linspace(0, 1, nr)
    R = r0 + (r1 - r0) * r
    phi = sweep_ * r ** 1.5
    be = np.radians(b0 + (b1 - b0) * r ** .7)
    cc_ = (c0 + (c1 - c0) * r) * (1 - .35 * step(.86, 1.02, r))
    V = np.zeros((nr, len(prof), 3))
    for i in range(nr):
        u = prof[:, 0] * cc_[i]
        v = prof[:, 1] * thick * cc_[i] + .05 * cc_[i] * (1 - (2 * prof[:, 0]) ** 2)
        tang = u * np.cos(be[i]) - v * np.sin(be[i])
        yy = -u * np.sin(be[i]) + v * np.cos(be[i])
        a = phi[i] + tang / R[i]
        V[i] = np.stack([R[i] * np.cos(a), yy + y, R[i] * np.sin(a) * ch], 1)
    k = len(prof)
    dr = np.gradient(V, axis=0)
    dc = np.roll(V, -1, 1) - np.roll(V, 1, 1)
    N = norm(np.cross(dr, dc))
    cen = V.mean(1, keepdims=True)
    if ((V - cen) * N).sum() < 0:
        N = -N
    i = (np.arange(nr - 1)[:, None] * k + np.arange(k)[None]).ravel()
    j = (np.arange(nr - 1)[:, None] * k + (np.arange(k)[None] + 1) % k).ravel()
    F = np.vstack([np.stack([i, j, j + k], 1), np.stack([i, j + k, i + k], 1)])
    b = fix(Mesh(V.reshape(-1, 3), N.reshape(-1, 3), F))
    return join([b.rot('y', 2 * np.pi * q / n) for q in range(n)])


put('rotorA', blades(27, .118, .512, .088, .098, 62, 27, .62, .075, 0), 'Blade')
hub = lathe([(0, .076), (.022, .075), (.045, .068), (.060, .056)], 40)
put('rotorA', hub, 'Dark')
put('rotorA', lathe([(.060, .056), (.064, .057), (.068, .052)], 40), 'Ring')
put('rotorA', lathe([(.068, .052), (.092, .030), (.108, .002), (.116, -.030), (.116, -.052), (.10, -.056), (0, -.056)], 40), 'Chrome')
put('rotorA', emblem(.058, .003, 0).rot('y', np.pi).move([0, .0745, 0]), 'Chrome')
put('rotorB', blades(11, .108, .512, .11, .14, 55, 24, -.45, .06, 0, -1, 9), 'Blade')
put('rotorB', lathe([(0, .036), (.10, .036), (.108, .028), (.108, -.03), (.09, -.045), (0, -.05)], 36), 'Metal')

# ---------- каркас, батарея, проводка ----------
print('systems', flush=True)
FL = .226                                                  # уровень пола
def mir(m):
    return m + m.scale([-1, 1, 1])


for z0 in (RZF, RZR):
    a = np.linspace(0, 2 * np.pi, 49)[:-1]
    for y in (.33, .60):
        r = sweep(np.stack([RX + .60 * np.cos(a), np.full(48, y), z0 + .60 * np.sin(a)], 1), circ(.013, 8), closed=True)
        put('frame', mir(r), 'Metal')
    for q in np.radians([45, 135, 225, 315]):
        put('frame', mir(tube([[RX + .60 * np.cos(q), .33, z0 + .60 * np.sin(q)], [RX + .60 * np.cos(q), .60, z0 + .60 * np.sin(q)]], .010, 8, 2)), 'Metal')
put('frame', mir(tube([[.62, .30, 1.66], [.86, .30, .95], [.93, .30, 0], [.86, .30, -1.0], [.62, .30, -1.70]], .022, 10, 40)), 'Metal')
put('frame', mir(tube([[.56, .60, 1.66], [.80, .60, 1.05], [.90, .59, 0], [.82, .62, -1.05], [.58, .66, -1.70]], .018, 10, 40)), 'Metal')
for z in (1.62, 1.12, -1.18, -1.66):
    w = .60 if abs(z) > 1.4 else .80
    put('frame', tube([[-w, .30, z], [0, .285, z], [w, .30, z]], .018, 8, 14), 'Metal')
for z, z2 in ((1.05, .55), (.55, .05), (.05, -.45), (-.45, -1.05)):
    put('frame', mir(tube([[.86, .30, z], [.87, .59, z2]], .010, 8, 2)), 'Metal')
put('battery', box(1.46, .026, 2.14, .010).move([0, .138, -.03]), 'Metal')
for i in range(2):
    for k in range(7):
        x, z = -.355 + i * .71, .84 - k * .29
        put('battery', box(.67, .062, .262, .012).move([x, .183, z]), 'Cell')
        put('battery', box(.60, .005, .030, .002).move([x, .2145, z]), 'Glow')
        put('battery', box(.05, .014, .06, .005).move([x * .10, .214, z]), 'Signal')
put('battery', tube([[0, .218, .90], [0, .218, -.95]], .008, 8, 6), 'Signal')
for s in (1, -1):
    for z0, z1, z2 in ((RZF, .92, 1.50), (RZR, -.98, -1.52)):
        for o in (0, .032):
            P = [[s * (.10 + o), .250, z1], [s * (.34 + o), .245, z1 + np.sign(z0) * .22], [s * (.52 + o * .6), .235, z2], [s * (.72), .30 + o, z0 * .93], [s * .98, .36 + o * .5, z0]]
            put('cables', tube(P, .0105, 8, 34), 'Signal')
        put('cables', box(.24, .10, .20, .02).move([s * .30, .30, z0 * .86]), 'Metal')
        for k in range(5):
            put('cables', box(.22, .018, .008, .003).move([s * .30, .355, z0 * .86 - .07 + k * .035]), 'Metal')
for s in (1, -1):
    put('avionics', box(.20, .09, .26, .012).move([s * .15, .345, 1.40]), 'Dark')
    put('avionics', box(.16, .004, .012, .001).move([s * .15, .392, 1.46]), 'Glow')
    for k in range(6):
        put('avionics', box(.17, .012, .008, .002).move([s * .15, .393, 1.41 - k * .022]), 'Metal')
for nm, z, y in (('chuteF', 2.24, .56), ('chuteR', -2.50, .60)):
    put(nm, box(.40, .17, .29 if z > 0 else .22, .04).move([0, y, z]), 'Fabric')
    put(nm, box(.41, .176, .03, .012).move([0, y, z]), 'Signal')
    put(nm, box(.30, .012, .20 if z > 0 else .14, .005).move([0, y + .09, z]), 'Metal')
    put(nm, mir(tube([[.17, y - .06, z], [.30, y - .14, z - .10 * np.sign(z)], [.42, .34, z - .32 * np.sign(z)]], .008, 6, 12)), 'Metal')
# ножки: карбоновая рессора, как беговой протез. Локально: z вдоль хода, y вверх, шарнир в нуле, земля на y=-.285
LEG = dict(x=.44, y=.185, z=1.21, yaw=np.radians(35))
Pb = A([(0, 0), (-.046, -.070), (-.050, -.160), (.012, -.236), (.080, -.266), (.155, -.258)])
t_ = np.r_[0, np.cumsum(np.linalg.norm(np.diff(Pb, axis=0), axis=1))]
tb = np.linspace(0, t_[-1], 34)
Bz, By = CubicSpline(t_, Pb[:, 0])(tb), CubicSpline(t_, Pb[:, 1])(tb)
w_ = np.interp(tb / t_[-1], [0, .3, .7, .92, 1], [.036, .040, .056, .060, .046])
P = np.stack([Bz * 0, By, Bz], 1)
T_ = norm(np.gradient(P, axis=0))
nb = np.cross(T_, [1, 0, 0])
def ribbon(P, up, w, h):
    m = None
    k = 10
    a_ = np.arange(k) / k * 2 * np.pi
    c_, s_ = np.cos(a_), np.sin(a_)
    pr = np.stack([np.sign(c_) * np.abs(c_) ** .5, np.sign(s_) * np.abs(s_) ** .6], 1)
    V = P[:, None] + A([1., 0, 0]) * (pr[None, :, :1] * w[:, None, None] / 2) + up[:, None] * (pr[None, :, 1:] * h / 2)
    N = norm(np.cross(np.gradient(V, axis=0), np.roll(V, -1, 1) - np.roll(V, 1, 1)))
    if ((V - P[:, None]) * N).sum() < 0:
        N = -N
    n_ = len(P)
    i = (np.arange(n_ - 1)[:, None] * k + np.arange(k)[None]).ravel()
    j = (np.arange(n_ - 1)[:, None] * k + (np.arange(k)[None] + 1) % k).ravel()
    F = np.vstack([np.stack([i, j, j + k], 1), np.stack([i, j + k, i + k], 1)])
    cap = [[0, a, a + 1] for a in range(1, k - 1)]
    F = np.vstack([F, cap, A(cap) + (n_ - 1) * k])
    return fix(Mesh(V.reshape(-1, 3), N.reshape(-1, 3), F))
put('leg', ribbon(P, nb, w_, .010), 'Carbon')
k = tb / t_[-1] > .60
dn = np.where(nb[:, 1:2] > 0, -1, 1) * nb
put('leg', ribbon(P[k] + dn[k] * .0098, nb[k], w_[k] * 1.02, .0095), 'Dark')
for u in np.linspace(.64, .97, 7):
    i = int(u * 33)
    put('leg', box(w_[i] * .9, .004, .006, .001).move(P[i] + dn[i] * .0155), 'Dark')
put('leg', lathe([(0, -.030), (.017, -.030), (.019, -.028), (.019, .028), (.017, .030), (0, .030)], 22).rot('z', np.pi / 2), 'Metal')
put('leg', lathe([(.0193, -.006), (.0205, -.004), (.0205, .004), (.0193, .006)], 22).rot('z', np.pi / 2), 'Signal')
put('leg', tube([[0, .004, .050], [0, -.105, .044]], .0095, 12, 0), 'Metal')
put('leg', tube([[0, -.100, .0445], [0, -.232, .030]], .0055, 10, 0), 'Chrome')
put('leg', box(.030, .016, .022, .005).move([0, -.234, .028]), 'Metal')
put('leg', box(.012, .012, .060, .004).move([0, .004, .026]), 'Metal')
for nm, s in (('flapA', 1), ('flapB', -1)):                # створки ниши: ось вдоль длинной внешней кромки
    m = box(.043, .006, .335, .0025).move([-s * .0225, 0, .135])
    put(nm, m, 'Dark'), put(nm, box(.030, .003, .29, .001).move([-s * .0225, .0045, .135]), 'Metal')
LEGS = {}
for nm, sx, sz in (('FL', 1, 1), ('FR', -1, 1), ('RL', 1, -1), ('RR', -1, -1)):
    LEGS[nm] = (LEG['x'] * sx, LEG['y'], LEG['z'] * sz)
    put('avionics', box(.075, .05, .05, .008).move([LEG['x'] * sx, .215, LEG['z'] * sz]), 'Metal')

# ---------- салон ----------
print('cabin', flush=True)
n = 200
c0 = resample(CAN.contour(.012), n)
c2 = c0 * [.965, .985]
c2[:, 1] = np.clip(c2[:, 1], -1.42, 1.44)
for _ in range(12):
    c2 = (np.roll(c2, 1, 0) + 2 * c2 + np.roll(c2, -1, 0)) / 4
cen = A([0, 0])
def ringrow(k, y):
    return np.stack([c2[:, 0] * k, np.full(n, y), c2[:, 1] * (1 - (1 - k) * .55)], 1)
def loft(rows, mat, inward=True):
    V = np.stack(rows)
    d1 = np.roll(V, -1, 1) - np.roll(V, 1, 1)
    N = norm(np.cross(d1, np.gradient(V, axis=0)))
    ctr = V.mean((0, 1))
    w = ((ctr - V) * N).sum(-1).mean()
    if (w < 0) == inward:
        N = -N
    k = len(rows)
    i = (np.arange(k - 1)[:, None] * n + np.arange(n)[None]).ravel()
    j = (np.arange(k - 1)[:, None] * n + (np.arange(n)[None] + 1) % n).ravel()
    m = fix(Mesh(V.reshape(-1, 3), N.reshape(-1, 3), np.vstack([np.stack([i, j, j + n], 1), np.stack([i, j + n, i + n], 1)])))
    put('tub', m, mat)
SH = np.stack([c0[:, 0], hull_top(np.abs(c0[:, 0]), c0[:, 1]) - .044, c0[:, 1]], 1)
shelf = []
for q_ in np.linspace(0, 1, 7):
    shelf.append(SH * (1 - q_) + ringrow(1.0, .715) * q_)
loft(shelf, 'Suede')
loft([ringrow(1.0, .715), ringrow(.985, .64), ringrow(.965, .56)], 'Leather')
loft([ringrow(.965, .56), ringrow(.94, .46), ringrow(.91, .36), ringrow(.88, .30), ringrow(.83, FL + .008), ringrow(.80, FL)], 'Suede')
out_ = [r * [1, 1, 1] + (r - [0, 0, 0]) * [.016, 0, .010] for r in (ringrow(1.0, .705), ringrow(.965, .56), ringrow(.94, .46), ringrow(.88, .30), ringrow(.80, FL - .012))]
loft(out_, 'Carbon', inward=False)
for s in (1, -1):
    zz = np.linspace(-1.12, 1.06, 60)
    ol = plan.contour(.045)
    ol = ol[(s * ol[:, 0] > 0) & (np.abs(ol[:, 1]) < 1.3)]
    ol = ol[np.argsort(ol[:, 1])]
    xo = np.interp(zz, ol[:, 1], ol[:, 0])
    ii = c2[(s * c2[:, 0] > 0)]
    ii = ii[np.argsort(ii[:, 1])]
    xi = np.interp(zz, ii[:, 1], ii[:, 0]) * 1.012
    kk = A([(0, .690), (.10, .672), (.30, .600), (.55, .535), (.80, .500), (1., .455), (1.02, .40)])
    G2 = np.stack([np.stack([xi + (xo - xi) * q_, np.full(60, y_) - .020 * zz, zz], 1) for q_, y_ in kk])
    N2 = norm(np.cross(np.gradient(G2, axis=0), np.gradient(G2, axis=1)))
    if N2[..., 1].mean() < 0: N2 = -N2
    i = (np.arange(len(kk) - 1)[:, None] * 60 + np.arange(59)[None]).ravel()
    put('sill', fix(Mesh(G2.reshape(-1, 3), N2.reshape(-1, 3), np.vstack([np.stack([i, i + 1, i + 61], 1), np.stack([i, i + 61, i + 60], 1)]))), 'Dark')
    zq = zz[8:-8]
    lx = (xi + (xo - xi) * .56)[8:-8]
    put('sill', sweep(np.stack([lx, .5345 - .020 * zq, zq], 1), circ(.005, 6)), 'Glow')
    for k in range(5):
        lx = (xi + (xo - xi) * (.62 + .035 * k))[16:-16]
        put('sill', sweep(np.stack([lx, .5305 - .0048 * k - .020 * zz[16:-16], zz[16:-16]], 1), circ(.004, 6, .003)), 'Chrome')
fl = ringrow(.80, FL)
V = np.vstack([fl, [[0, FL, 0]]])
put('tub', fix(Mesh(V, np.tile([0, 1., 0], (n + 1, 1)), np.stack([np.arange(n), (np.arange(n) + 1) % n, np.full(n, n)], 1))), 'Suede')
put('tub', sweep(ringrow(.968, .552), circ(.005, 6), closed=True), 'Glow')
put('tub', sweep(ringrow(.99, .705), circ(.012, 8, .016), closed=True), 'Dark')
put('tub', sweep(ringrow(1.03, FL - .012), circ(.02, 8), closed=True), 'Carbon')

REC = np.radians(28)
def seatf(p, puff=True):
    x, y, z = p.T
    ax_ = np.abs(x)
    q = rx(p, (0, .128, .03), -.12)
    f = sd_box(np.c_[ax_, q[:, 1], q[:, 2]], (0, 0, .02), (.225, .062, .265), .055)
    f = smin(f, sd_cap(np.c_[ax_, q[:, 1], q[:, 2]], (.205, .035, -.20), (.215, .030, .25), .045), .05)
    b = rx(p, (0, .135, -.19), -REC)
    wd = .235 - .05 * step(.36, .72, b[:, 1])
    bk = sd_box(np.c_[ax_ / wd * .235, b[:, 1], b[:, 2]], (0, .34, -.02), (.235, .37, .055), .05)
    f = smin(f, bk, .05)
    f = smin(f, sd_cap(np.c_[ax_, b[:, 1], b[:, 2]], (.215, .10, .035), (.165, .62, .025), .050, .036), .06)
    h = sd_box(np.c_[ax_, b[:, 1], b[:, 2]], (0, .815, .005), (.135, .080, .048), .045)
    return np.minimum(f, h)


SC = .013 if FAST else .0085
S = field_mesh(seatf, [0, .02, -.75], [.32, 1.08, .36], SC, .35 if FAST else .20, mirror=True)
put('seat', S, 'Leather')


def quilt(ctr_, half_, nu, nv, frame, du, dv):
    """Стёганая вставка: сетка, спроецированная на кресло, с ромбами."""
    u = np.linspace(-1, 1, nu)
    v = np.linspace(-1, 1, nv)
    Uq, Vq = np.meshgrid(u, v, indexing='ij')
    P = frame(Uq * half_[0], Vq * half_[1])
    sh = P.shape
    P = project(seatf, P.reshape(-1, 3), 8, .05)
    N = norm(grad(seatf, P))
    a, b = (Uq * half_[0] / du + Vq * half_[1] / dv).ravel(), (Uq * half_[0] / du - Vq * half_[1] / dv).ravel()
    pf = (np.abs(np.sin(np.pi * a)) * np.abs(np.sin(np.pi * b))) ** .45
    ed = np.minimum(1, np.minimum(1 - np.abs(Uq), (1 - np.abs(Vq)) * half_[1] / half_[0]).ravel() * 9)
    V = P + N * (.0015 + .0105 * pf * ed - .004 * (1 - ed))[:, None]
    V = V.reshape(sh)
    d0, d1 = np.gradient(V, axis=0), np.gradient(V, axis=1)
    M = norm(np.cross(d0, d1)).reshape(-1, 3)
    if (M * N).sum() < 0:
        M = -M
    i = (np.arange(nu - 1)[:, None] * nv + np.arange(nv - 1)[None]).ravel()
    m = fix(Mesh(V.reshape(-1, 3), M, np.vstack([np.stack([i, i + nv, i + nv + 1], 1), np.stack([i, i + nv + 1, i + 1], 1)])))
    # прострочка
    th = []
    return m



def inv(a, piv):
    s_, k_ = np.sin(a), np.cos(a)
    return lambda u, q1, q2: np.stack([u, piv[1] + k_ * q1 - s_ * q2, piv[2] + s_ * q1 + k_ * q2], -1)


bk_, cu_ = inv(-REC, (0, .135, -.19)), inv(-.12, (0, .128, .03))
put('seat', quilt(0, (.135, .205), 31 if not FAST else 21, 55 if not FAST else 31, lambda u, v: bk_(u, .445 + v, np.full_like(u, .06)), .075, .115), 'Quilt')
put('seat', quilt(0, (.150, .190), 31 if not FAST else 21, 41 if not FAST else 25, lambda u, v: cu_(u, np.full_like(u, .08), .045 + v), .075, .115), 'Quilt')
for s in (1, -1):                                          # кант, каркас, замки
    k = np.linspace(.12, .66, 24)
    P = project(seatf, bk_(np.full(24, s * .150), k, np.full(24, .07)), 8, .05)
    put('seat', sweep(P + [0, .001, .001], circ(.0032, 6)), 'Thread')
    put('seat', sweep(bk_(np.full(24, s * .262 - s * .055 * step(.3, .72, k)), k, np.full(24, -.03)), circ(.006, 6)), 'Glow')
    put('seat', box(.024, .05, .034, .006).move([s * .268, .170, -.12]), 'Signal')
    put('seat', box(.03, .03, .56, .008).move([s * .17, .018, .02]), 'Metal')
    put('seat', tube(bk_(np.full(2, s * .055), A([.70, .78]), np.full(2, -.01)), .007, 8, 0), 'Chrome')
    P = project(seatf, bk_(np.full(20, s * .118), np.linspace(.70, .10, 20), np.full(20, .07)), 8, .05)
    P[:, 0] = s * np.linspace(.085, .050, 20)               # четырёхточечные ремни
    P = project(lambda q: seatf(q) - .013, P, 8, .05)
    put('seat', sweep(P, A([(-.021, -.001), (.021, -.001), (.021, .001), (-.021, .001)]), up=norm(grad(seatf, P))), 'Belt')
P = np.stack([np.linspace(-.20, .20, 16), np.zeros(16), np.full(16, -.06)], 1)
P[:, 1] = .25
P = project(lambda q: seatf(q) - .012, P, 8, .05)
put('seat', sweep(P, A([(-.022, -.001), (.022, -.001), (.022, .001), (-.022, .001)]), up=norm(grad(seatf, P))), 'Belt')


def patch(fn, nu, nv, flip=False):
    u, v = np.linspace(0, 1, nu), np.linspace(0, 1, nv)
    U_, V_ = np.meshgrid(u, v, indexing='ij')
    P = fn(U_, V_)
    N = norm(np.cross(np.gradient(P, axis=0), np.gradient(P, axis=1))).reshape(-1, 3)
    if flip:
        N = -N
    i = (np.arange(nu - 1)[:, None] * nv + np.arange(nv - 1)[None]).ravel()
    return fix(Mesh(P.reshape(-1, 3), N, np.vstack([np.stack([i, i + nv, i + nv + 1], 1), np.stack([i, i + nv + 1, i + 1], 1)]), np.stack([U_.ravel(), 1 - V_.ravel()], 1)))


# торпедо: дуга поперёк кабины
xs = np.linspace(-.655, .655, 41)
zs = 1.285 - .20 * (xs / .66) ** 2
path = np.stack([xs, np.full(41, .0), zs], 1)
up_ = (0, 1, 0)
sgnp = A([(-.11, .635), (-.085, .678), (-.02, .695), (.05, .690), (.10, .665), (.112, .630), (.09, .590), (.02, .565), (-.06, .575)])
put('dash', sweep(path, sgnp, up=up_), 'Suede')
put('dash', sweep(path, A([(-.088, .47), (-.095, .545), (-.04, .566), (.04, .545), (.05, .47), (0, .43)]), up=up_), 'Leather')
put('dash', sweep(path, A([(-.10, .568), (-.10, .576), (-.02, .578), (-.02, .568)]), up=up_), 'Glow')
for s in (1, -1):
    put('dash', box(.03, .20, .10, .01).move([s * .30, .36, 1.24]), 'Metal')
probe = sweep(path, sgnp, up=up_)
side = 1 if probe.V[:, 2].min() < zs.min() - .09 else -1


EYE = A([.365, 1.154, .070])                                # точка глаз манекена 180 см
def disp(m, mat):
    v = m.V.mean(0)
    if (m.N * (EYE - m.V)).sum() < 0: m.N *= -1; fix(m)
    put('dash', m, mat)
    bk = m.copy(); bk.V -= m.N * .013; bk.N *= -1; bk.uv = None; fix(bk)
    put('dash', bk, 'Gloss'), put('dash', trim(m, .007, .008, -.004), 'Dark')
EL0, EL1, AZ, DD = np.radians(-25.2), np.radians(-15.2), np.radians(14.2), .90
def pd(u, v):                                              # приборы пилота: дуга вокруг глаз, все точки на одном расстоянии
    az, el = AZ * (1 - 2 * u), EL0 + (EL1 - EL0) * v
    return np.stack([EYE[0] + DD * np.sin(az) * np.cos(el), EYE[1] + DD * np.sin(el), EYE[2] + DD * np.cos(az) * np.cos(el)], -1)
disp(patch(pd, 33, 7), 'Screen')
MC = A([0, .772, .815])
def md(u, v):                                              # общий сенсорный экран над консолью
    x, y = .134 * (1 - 2 * u), .092 * (2 * v - 1)
    return np.stack([x, MC[1] + y * np.cos(.62), MC[2] + y * np.sin(.62) + .10 * x * x / .134], -1)
disp(patch(md, 21, 5), 'Screen2')
def brk(p):
    q = np.c_[np.abs(p[:, 0] - .365), p[:, 1], p[:, 2]]
    f = sd_cap(q, (0, .600, 1.175), (0, .700, 1.085), .024, .017)
    f = smin(f, sd_cap(q, (0, .700, 1.085), (.100, .835, .950), .016, .011), .035)
    q = np.c_[np.abs(p[:, 0]), p[:, 1], p[:, 2]]
    g_ = sd_cap(q, (0, FL + .16, .900), (0, .600, .905), .034, .022)
    g_ = smin(g_, sd_cap(q, (0, .600, .905), (.066, .765, .838), .018, .011), .035)
    g_ = smin(g_, sd_cap(q, (0, .600, .905), (0, .640, 1.13), .017, .022), .035)
    return np.minimum(f, g_)
put('dash', field_mesh(brk, [-.13, .34, .77], [.52, .88, 1.24], .012 if FAST else .0075, .6 if FAST else .34), 'Cage')
for x in np.linspace(-.5, .5, 5):
    z = 1.285 - .20 * (x / .66) ** 2 - .108
    put('dash', box(.13, .026, .012, .005).move([x, .600, z + .006]), 'Dark')
    put('dash', box(.115, .003, .013, .001).move([x, .600, z + .003]), 'Chrome')

# центральная консоль
put('console', box(.175, .19, 1.86, .035).move([0, FL + .085, -.02]), 'Dark')
for s in (1, -1):
    put('console', box(.006, .008, 1.70, .002).move([s * .083, FL + .150, -.02]), 'Glow')
put('console', box(.150, .050, .30, .022).move([0, FL + .205, .16]), 'Leather')
put('console', box(.130, .050, .285, .022).move([.094, .512, .475]), 'Leather')      # подлокотник под правую руку
put('console', box(.050, .09, .16, .015).move([.075, .445, .47]), 'Dark')
put('console', sweep(np.stack([np.full(12, .160), np.full(12, .505), np.linspace(.35, .60, 12)], 1), circ(.003, 6)), 'Thread')
put('console', box(.150, .065, .30, .028).move([0, FL + .215, -.72]), 'Leather')
top = FL + .182
def flatp(w, z0, z1, y):
    m = patch(lambda u, v: np.stack([w * (.5 - u), y + 0 * u, z0 + (z1 - z0) * v], -1), 2, 2)
    m.N[:] = [0, 1, 0]
    return fix(m)
put('console', flatp(.135, -.20, -.06, top + .002), 'Screen3')
put('console', lathe([(0, .030), (.026, .029), (.030, .026), (.032, .004), (.036, 0)], 32).move([0, top, -.30]), 'Chrome')
put('console', lathe([(.0365, .0), (.0405, .003), (.044, 0)], 32).move([0, top, -.30]), 'Glow')
# джойстик под правой рукой пилота
J = A([.104, .448, .668])
put('console', lathe([(0, -.045), (.050, -.045), (.058, -.038), (.058, -.004), (.054, 0), (0, 0)], 32).move(J), 'Dark')
put('console', box(.11, .05, .10, .02).move([.055, .405, .668]), 'Dark')
put('stick', lathe([(0, .012), (.046, .012), (.054, .008), (.056, 0)], 32).move(J), 'Metal')
put('stick', lathe([(.047, .0125), (.050, .0145), (.053, .0125)], 32).move(J), 'Glow')
def stickf(p):
    q = p - J
    f = sd_cap(q, (0, 0, 0), (0, .07, -.004), .020, .014)
    f = smin(f, sd_cap(q, (0, .070, -.004), (0, .150, .010), .021, .024), .02)
    f = smin(f, sd_cap(q, (0, .158, .008), (0, .172, .030), .026, .020), .02)
    return f
put('stick', field_mesh(stickf, J - .07, J + [.07, .22, .08], .006, .5), 'Leather')
put('stick', box(.013, .030, .010, .004).rot('x', -.3).move(J + [0, .140, .036]), 'Signal')
put('stick', box(.016, .008, .016, .003).move(J + [0, .196, .018]), 'Signal')
put('stick', box(.026, .006, .014, .003).move(J + [0, .186, -.004]), 'Chrome')
# рычаг высоты под левой рукой: вверх, значит выше
LV = A([.622, .470, .760])
put('console', box(.072, .048, .29, .020).move([.622, .508, .475]), 'Leather')
put('console', box(.050, .10, .30, .018).move([.640, .452, .54]), 'Dark')
put('console', box(.040, .070, .085, .012).move([.632, .462, .755]), 'Metal')
def levf(p):
    q = p - LV
    f = sd_cap(q, (0, 0, 0), (0, .060, -.030), .015, .011)
    f = smin(f, sd_cap(q, (0, .060, -.030), (0, .104, -.092), .011, .012), .02)
    return smin(f, sd_cap(q, (-.034, .108, -.100), (.032, .108, -.100), .0185, .0185), .018)
put('lever', field_mesh(levf, LV + [-.07, -.03, -.14], LV + [.07, .15, .04], .0055, .5), 'Leather')
put('lever', box(.016, .010, .012, .003).move(LV + [-.012, .124, -.106]), 'Signal')
put('lever', box(.012, .008, .020, .003).move(LV + [.018, .125, -.102]), 'Chrome')
put('lever', lathe([(0, -.022), (.020, -.022), (.022, -.018), (.022, .018), (.020, .022), (0, .022)], 24).rot('z', np.pi / 2).move(LV), 'Metal')
for x in (.25, .48):                                       # рельсы регулировки педалей
    put('pedals', box(.012, .010, .34, .003).move([x, FL + .008, 1.11]), 'Metal')
for x in (.25, .48):
    put('pedals', box(.085, .15, .014, .006).rot('x', -.55).move([x, FL + .090, 1.165]), 'Metal')
    for k in range(4):
        put('pedals', box(.070, .008, .008, .003).rot('x', -.55).move([x, FL + .045 + k * .030, 1.151 + k * .018 - .01]), 'Dark')
    put('pedals', tube([[x, FL + .05, 1.195], [x, FL + .012, 1.245]], .009, 8, 0), 'Metal')


# ---------- манекен (локально к креслу, рост 180) ----------
def manf(p):
    x, y, z = p.T
    q = np.c_[np.abs(x), y, z]
    hip, ch = bk_(A([0.]), A([.155]), A([.165]))[0], bk_(A([0.]), A([.52]), A([.165]))[0]
    f = sd_cap(q, hip * [0, 1, 1] + [.06, 0, 0], ch * [0, 1, 1] + [.085, 0, 0], .105, .110)
    nk, hd = bk_(A([0.]), A([.69]), A([.165]))[0], bk_(A([0.]), A([.80]), A([.185]))[0]
    f = smin(f, sd_cap(q, ch, nk, .06, .055), .06)
    f = smin(f, sd_cap(q, hd - [0, .012, 0], hd + [0, .030, .004], .080, .088), .025)
    kn = A([.115, .425, .385])
    f = smin(f, sd_cap(q, hip + [.085, .0, .03], kn, .080, .060), .06)
    f = smin(f, sd_cap(q, kn, [.115, .06, .60], .057, .040), .03)
    f = smin(f, sd_cap(q, [.115, .045, .59], [.120, .035, .74], .038, .032), .03)
    sh = bk_(A([0.]), A([.60]), A([.155]))[0]
    el = A([.262, .365, .02])
    f = smin(f, sd_cap(q, sh + [.175, 0, 0], el, .052, .042), .04)
    f = smin(f, sd_cap(q, el, [.260, .348, .27], .040, .032), .02)
    return f


put('manikin', field_mesh(manf, [0, -.02, -.65], [.40, 1.25, 1.02], .016, .5, mirror=True), 'Manikin')

# ---------- сборка, затенение, экспорт ----------
SEATS = {'FL': (.365, FL, .39), 'FR': (-.365, FL, .39), 'RL': (.365, FL, -.566), 'RR': (-.365, FL, -.566)}
DUCTS = {'FL': (RX, 0, RZF), 'FR': (-RX, 0, RZF), 'RL': (RX, 0, RZR), 'RR': (-RX, 0, RZR)}
YA, YB = .615, .335
AXL = (float(AXH[0]), float(AXH[1]), 0.)
shared = {'pane': [(AXL, 'L'), ((-AXL[0], AXL[1], 0.), 'R')], 'pinA': [(AXL, 'L'), ((-AXL[0], AXL[1], 0.), 'R')], 'pinB': [(AXL, 'L'), ((-AXL[0], AXL[1], 0.), 'R')],
          'seat': [(SEATS[k], k) for k in SEATS], 'manikin': [(SEATS[k], k) for k in SEATS],
          'leg': [(LEGS[k], k) for k in LEGS], 'flapA': [(LEGS[k], k) for k in LEGS], 'flapB': [(LEGS[k], k) for k in LEGS],
          'ductF': [(DUCTS[k], k) for k in ('FL', 'FR')], 'ductR': [(DUCTS[k], k) for k in ('RL', 'RR')], 'motor': [(DUCTS[k], k) for k in DUCTS],
          'rotorA': [((DUCTS[k][0], YA, DUCTS[k][2]), k) for k in DUCTS], 'rotorB': [((DUCTS[k][0], YB - .10, DUCTS[k][2]), k) for k in DUCTS]}
HY = float(CP.roof(A([0.]), A([.082]))[0, 1]) - .012
piv = {'doorL': (AXH[0], AXH[1], 0), 'doorR': (-AXH[0], AXH[1], 0), 'stick': tuple(J), 'lever': tuple(LV)}
for n_ in ('pane', 'pinA', 'pinB'):                       # координаты от оси петель
    parts[n_] = [(m.move([-AXL[0], -AXL[1], 0]), mt) for m, mt in parts[n_]]
MX = ('ductF', 'ductR', 'pane', 'pinA', 'pinB')
merged = {}
for n_, L in parts.items():
    d = {}
    for m, mt in L:
        d.setdefault(mt, []).append(m)
    merged[n_] = {k: join(v) for k, v in d.items()}
tot = {n_: sum(len(m.F) for m in d.values()) for n_, d in merged.items()}
print(json.dumps(tot), sum(tot.values()), 'с копиями', sum(v * len(shared.get(k, [0])) for k, v in tot.items()))
items, ref = [], []
SKIP = {'Glass', 'Manikin'}
for n_, d in merged.items():
    for k, m in d.items():
        for i, (o, _) in enumerate(shared.get(n_, [((0, 0, 0), '')])):
            if i == 0:
                ref.append((n_, k))
                items.insert(len(ref) - 1, (m.move(o), k not in SKIP and n_ not in ('manikin', 'leg', 'flapA', 'flapB')))
            else:
                if n_ not in ('leg', 'flapA', 'flapB'):
                    items.append(((m.scale([-1, 1, 1]) if n_ in MX else m).move(o), k not in SKIP and n_ != 'manikin'))
gnd = Mesh(A([[-9, 0, -9], [9, 0, -9], [9, 0, 9], [-9, 0, 9]]), np.tile([0, 1., 0], (4, 1)), A([[0, 2, 1], [0, 3, 2]]))
print('ao', flush=True)
occ = [x for x in items]
first = items[:len(ref)]
import trimesh
aos = bake_ao(first + [(m, o) for m, o in items[len(ref):] if o][:0] + [], 24 if FAST else 80) if False else None
def bake(first, allocc, rays):
    # считаем вершины только уникальных сеток, заслоняют все
    ms = [(m, False) for m, _ in first] + [(join([m for m, o in allocc if o]), True)]
    keep = ms[-1][0]
    probe_ = Mesh(keep.V[:3], keep.N[:3], A([[0, 1, 2]]))
    return bake_ao_occ([m for m, _ in first], keep, rays)
def bake_ao_occ(ms, oc, rays, far=1.0):
    from trimesh.ray.ray_pyembree import RayMeshIntersector
    R = RayMeshIntersector(trimesh.Trimesh(oc.V, oc.F, process=False))
    tri = oc.V[oc.F]
    fnm = np.cross(tri[:, 1] - tri[:, 0], tri[:, 2] - tri[:, 0])
    V, N = np.vstack([m.V for m in ms]), norm(np.vstack([m.N for m in ms]))
    i = np.arange(rays) + .5
    ph = np.pi * (1 + 5 ** .5) * i
    z = np.sqrt(1 - i / rays)
    b0 = np.stack([np.cos(ph) * np.sqrt(1 - z * z), np.sin(ph) * np.sqrt(1 - z * z), z], 1)
    h = np.where(np.abs(N[:, :1]) > .7, [[0, 1., 0]], [[1., 0, 0]])
    t_ = norm(np.cross(h, N))
    b_ = np.cross(N, t_)
    out = np.zeros(len(N))
    for d in b0:
        D = t_ * d[0] + b_ * d[1] + N * d[2]
        O = V + N * .005
        hit = R.intersects_first(O, D)
        k = np.flatnonzero(hit >= 0)
        f = fnm[hit[k]]
        den = (f * D[k]).sum(1)
        dist = ((tri[hit[k], 0] - O[k]) * f).sum(1) / np.where(np.abs(den) < 1e-14, 1e-14, den)
        out[k] += np.clip(1 - np.abs(dist) / far, 0, 1)
    ao = 1 - out / rays
    r, c_ = [], 0
    for m in ms:
        r.append(ao[c_:c_ + len(m.V)])
        c_ += len(m.V)
    return r
aos = bake(first, items, 20 if FAST else 90)
AO = {k: a for k, a in zip(ref, aos)}

G_ = GLB()
def srgb(h):
    c_ = A([int(h[i:i + 2], 16) for i in (0, 2, 4)]) / 255
    return [float(v) for v in np.where(c_ <= .04045, c_ / 12.92, ((c_ + .055) / 1.055) ** 2.4)]
def M_(n_, col, metal, rough, em=None, **k):
    d = dict(pbrMetallicRoughness=dict(baseColorFactor=srgb(col) + [k.pop('a', 1.)], metallicFactor=metal, roughnessFactor=rough), **k)
    if em:
        d['emissiveFactor'] = srgb(em)
    G_.material(n_, **d)
M_('Cord', '1c1512', 0, .5)
M_('Cage', 'a39a90', 1., .27)
M_('Paint', 'c3c8ce', .92, .24); M_('Inner', '2a2d31', .4, .6); M_('Dark', '121417', .35, .42); M_('Carbon', '17191c', .3, .35)
M_('Gloss', '08090a', .2, .12); M_('Chrome', 'e4e6e8', 1., .09); M_('Metal', '9aa0a7', 1., .34); M_('Blade', 'b4b9bf', 1., .26)
M_('Glass', '0c1218', 0., .03, a=.42, alphaMode='BLEND', doubleSided=True)
M_('LampFront', 'ffffff', 0, .3, 'ffffff'); M_('LampHead', 'ffffff', 0, .3, 'ffffff'); M_('LampRear', 'ff1a12', 0, .3, 'ff1a12')
M_('LampTurn', 'ff8a1e', 0, .3, 'ff7a10'); M_('LampTail', 'ffffff', 0, .3, 'ffffff'); M_('Port', 'ff2a1e', 0, .3, 'ff2a1e'); M_('Starboard', '19d46b', 0, .3, '19d46b')
M_('Ring', '8fdcff', 0, .3, '8fdcff'); M_('Glow', '8fdcff', 0, .3, '8fdcff'); M_('Signal', 'ff631f', 0, .45, '661f05')
M_('Leather', 'e6dfd3', 0, .52); M_('Quilt', 'e6dfd3', 0, .50); M_('Suede', '1b1d21', 0, .92); M_('Thread', 'b98a55', 0, .6); M_('Belt', '20242a', 0, .7)
M_('Cell', '27333f', .5, .38); M_('Fabric', 'e9e4da', 0, .8); M_('Screen', '000000', 0, .2, 'ffffff'); M_('Screen2', '000000', 0, .2, 'ffffff'); M_('Screen3', '000000', 0, .2, 'ffffff')
M_('Manikin', 'b9c4cf', 0, .55)
q = 1 / 8192.
root = G_.node(name='AERION_GT')
def SCL(n_, suf):
    if (n_ in ('ductF', 'ductR') and suf[1] == 'R') or (n_ in ('pane', 'pinA', 'pinB') and suf == 'R'):
        return dict(scale=[-1, 1, 1])
    if n_ in ('leg', 'flapA', 'flapB'):
        sx, sz = 1 if suf[1] == 'L' else -1, 1 if suf[0] == 'F' else -1
        a = LEG['yaw'] * sx * sz / 2
        return dict(scale=[sx, 1, sz], rotation=[0., float(np.sin(a)), 0., float(np.cos(a))])
    return {}
ck = merged['cage']['Cage']                                # загрузка каркаса по расчёту, в альфа-канале
dq, iq = cKDTree(np.vstack([CX])).query(ck.V, k=4)
ck.a = ((CU[iq] / np.maximum(dq, .004) ** 2).sum(1) / (1 / np.maximum(dq, .004) ** 2).sum(1))
for n_, d in merged.items():
    p0 = A(piv.get(n_, (0, 0, 0)), float)
    mi = G_.mesh(n_, [(m, k, AO[(n_, k)]) for k, m in d.items()], q, p0)
    for o, suf in shared.get(n_, [(tuple(p0), '')]):
        nd = G_.node(root, name=n_ + ('_' + suf if suf else ''), translation=[float(v) for v in o], **SCL(n_, suf))
        G_.node(nd, name=n_ + '_geo', mesh=mi, scale=[q] * 3)
HERE = os.path.dirname(os.path.abspath(__file__)); out = os.path.join(HERE, 'aerion-gt.glb')
G_.save(out)
V = np.vstack([m.V for m, _ in items if True])
print('габариты', V.min(0), V.max(0))

# запасы над головой и до колен: измеряем по сетке, а не на глаз
res = {}
cagef, doorf = field(CP, RB, .0045), field(CP, DR, .0045)
man = merged['manikin']['Manikin']
for hgt in (165, 180, 190):
    k = hgt / 180
    row = {}
    for r_, key in (('front', 'FL'), ('rear', 'RL')):
        hipz = -.06
        mv = man.V.copy()
        mv = (mv - [0, .10, hipz]) * k + [0, .10, hipz] + SEATS[key]
        head = mv[mv[:, 1] > mv[:, 1].max() - .25]
        # до внутренней поверхности остекления
        up = min(-CP.sd(head).max(), cagef(head).min(), doorf(head).min())
        knee = mv[(mv[:, 1] > .5) & (mv[:, 2] > SEATS[key][2] + .36) & (np.abs(mv[:, 0] - SEATS[key][0]) < .19)]
        if key == 'FL':
            ob = np.vstack([merged['dash'][q_].V for q_ in merged['dash']])
        else:
            ob = np.vstack([merged['seat'][q_].V for q_ in ('Leather', 'Metal')]) + SEATS['FL']
        kq = cKDTree(ob).query(knee)
        kd = kq[0].min()
        print(hgt, key, 'колено', knee[kq[0].argmin()].round(2), ob[kq[1][kq[0].argmin()]].round(2))
        if key == 'FL':
            pt = lambda *q: (bk_(A([q[0]]), A([q[1]]), A([q[2]]))[0] - [0, .10, hipz]) * k + [0, .10, hipz] + SEATS[key]
            sR, sL, ey = pt(-.175, .60, .155), pt(.175, .60, .155), pt(0, .815, .27)
            dst = lambda a, b: int(round(np.linalg.norm(A(a) - b) * 100))
            pc = pd(A([[.5]]), A([[.5]]))[0, 0]
            row['reach'] = dict(stick=dst(sR, J + [0, .12, 0]), lever=dst(sL, LV + [0, .108, -.10]), touch=dst(sR, MC), handle=dst(sR, [0, hy - .05, .10]), eye=dst(ey, pc), down=int(round(np.degrees(np.arctan2(ey[1] - pc[1], pc[2] - ey[2])))))
        row[r_] = dict(head=round(float(up) * 1000), knee=round(float(kd) * 1000))
    res[hgt] = row
print(json.dumps(res))
json.dump(dict(fit=res, cage=cage_info, size=(V.max(0) - V.min(0)).round(3).tolist(), tris=tot), open(os.path.join(HERE, 'fit.json'), 'w'))
