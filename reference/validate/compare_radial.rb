# ======================================================================
#  Check a radial grid from our GDS against a reference built here with
#  KLayout booleans (there is no Ruby radial-grid script to compare with).
#
#    klayout_app.exe -b -r compare_radial.rb -rd ours=radial_ours.gds \
#      -rd bar=40 -rd spacing=150 -rd hub=100 [-rd outer_r=1504.5] [-rd rim=215] [-rd tol=0.01]
#
#  Reference = disc (256-gon, outer_r) minus the windows, written out
#  independently of our engine from the definition (REVIEW, agreed with Ben):
#    * ring centres at hub + k * spacing while <= IN_R - spacing / 2;
#    * window bands: hub .. first ring, ring .. ring, last ring .. IN_R
#      (ring edges at centre -/+ bar / 2);
#    * 8 spokes, straight bars of width `bar` centred on radial lines at
#      angles 2 pi i / n; at a ring the spokes double while the next band's
#      arc between spoke bars at its outer edge exceeds 2 * spacing;
#    * a window between spokes phi and phi + 2 pi / n spans the angles
#      phi + asin(bar / 2r) .. phi + 2 pi / n - asin(bar / 2r) at radius r
#      (arcs with 2 nm sag here; the engine uses 10 nm).
#  Our layer 2 is merged (overlapping shapes) and XORed with the reference.
#  Export our grid without the institution name (spec "institution": "").
# ======================================================================
include RBA

def arg(name, default = nil)
  v = eval("defined?($#{name}) ? $#{name} : nil")
  v.nil? || v.to_s.empty? ? default : v.to_s
end

ours    = arg("ours") or abort "missing -rd ours=<our grid.gds>"
cell    = arg("cell", "GRID")
bar     = (arg("bar") or abort "missing -rd bar").to_f
sp      = (arg("spacing") or abort "missing -rd spacing").to_f
hub     = (arg("hub") or abort "missing -rd hub").to_f
outer_r = arg("outer_r", "1504.5").to_f
rim     = arg("rim", "215").to_f
tol     = arg("tol", "0.01").to_f
out     = arg("out", "xor_radial.gds")

ly = Layout.new; ly.read(ours)
dbu = ly.dbu
c = ly.cell(cell) or abort "cell #{cell} not found"
a = Region.new(c.begin_shapes_rec(ly.find_layer(2, 0))).merged

in_r = outer_r - rim
rings = []
k = 1
while hub + k * sp <= in_r - sp / 2.0 + 1e-9
  rings << hub + k * sp
  k += 1
end

def arc_width(r, n, w)
  r * (2 * Math::PI / n - 2 * Math.asin(w / (2.0 * r)))
end

def arc_pts(r, a0, a1)
  step = 2 * Math.acos(1 - 0.002 / r)
  m = [((a1 - a0).abs / step).ceil, 1].max
  (0..m).map { |i| a = a0 + (a1 - a0) * i / m; DPoint.new(r * Math.cos(a), r * Math.sin(a)) }
end

disc = Region.new(DPolygon.ellipse(DBox.new(-outer_r, -outer_r, outer_r, outer_r), 256).to_itype(dbu))
windows = Region.new
n = 8
count = 0
spokes = []
(0..rings.size).each do |b|
  r_in  = b == 0 ? hub : rings[b - 1] + bar / 2.0
  r_out = b == rings.size ? in_r : rings[b] - bar / 2.0
  if b > 0
    n *= 2 while arc_width(r_out, n, bar) > 2 * sp
  end
  spokes << n
  n.times do |i|
    phi = 2 * Math::PI * i / n
    phi2 = 2 * Math::PI * (i + 1) / n
    hi = Math.asin(bar / (2.0 * r_in))
    ho = Math.asin(bar / (2.0 * r_out))
    pts = arc_pts(r_in, phi + hi, phi2 - hi) + arc_pts(r_out, phi2 - ho, phi + ho)
    windows.insert(DPolygon.new(pts).to_itype(dbu))
    count += 1
  end
end
ref = disc - windows

x = a ^ ref
t = (tol / dbu).round
real = t > 0 ? x.sized(-t).sized(t) : x
puts "ours: #{ours} [#{cell}]  bar #{bar}, ring spacing #{sp}, hub #{hub} um"
puts "reference: rings at #{rings.map { |r| r.round(3) }.join(', ')} um; spokes per band #{spokes.join(' ')}; #{count} windows"
puts format("layer 2: ours %.1f um2 (%d merged polygons), reference %.1f um2", a.area * dbu**2, a.count, ref.area * dbu**2)
puts format("XOR %.4f um2 in %d pieces; after removing < %.3f um slivers: %.4f um2 in %d",
            x.area * dbu**2, x.count, 2 * tol, real.area * dbu**2, real.count)
xo = Layout.new; xo.dbu = dbu
xo.create_cell("XOR").shapes(xo.layer(102, 0)).insert(x)
opt = SaveLayoutOptions.new
opt.gds2_max_vertex_count = 4000
xo.write(out, opt)
puts real.is_empty? ? "MATCH (within tolerance)" : "DIFFERENCES FOUND - open #{out} in KLayout"
