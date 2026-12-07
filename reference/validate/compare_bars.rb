# ======================================================================
#  Check a parallel-bar grid from our GDS against a reference built here
#  with KLayout booleans (there is no Ruby bar-grid script to compare with).
#
#    klayout_app.exe -b -r compare_bars.rb -rd ours=bars_ours.gds \
#      -rd bar=50 -rd slot=80 [-rd outer_r=1504.5] [-rd rim=215] [-rd tol=0.01]
#
#  Reference = disc (256-gon, outer_r) minus the open slots, written out
#  independently of our engine with the same rule:
#    slots of width `slot` centred at x = j * (bar + slot); a slot is open
#    when its rectangle (half-length sqrt(IN_R^2 - x_far^2)) lies inside the
#    mesh radius IN_R = outer_r - rim and it is at least as long as wide.
#  Our layer 2 is merged (overlapping shapes) and XORed with the reference.
#  Export our grid with the orientation mark switched off.
# ======================================================================
include RBA

def arg(name, default = nil)
  v = eval("defined?($#{name}) ? $#{name} : nil")
  v.nil? || v.to_s.empty? ? default : v.to_s
end

ours    = arg("ours") or abort "missing -rd ours=<our grid.gds>"
cell    = arg("cell", "GRID")
bar     = (arg("bar") or abort "missing -rd bar").to_f
slot    = (arg("slot") or abort "missing -rd slot").to_f
outer_r = arg("outer_r", "1504.5").to_f
rim     = arg("rim", "215").to_f
tol     = arg("tol", "0.01").to_f
out     = arg("out", "xor_bars.gds")

ly = Layout.new; ly.read(ours)
dbu = ly.dbu
c = ly.cell(cell) or abort "cell #{cell} not found"
a = Region.new(c.begin_shapes_rec(ly.find_layer(2, 0))).merged

in_r  = outer_r - rim
pitch = bar + slot
disc  = Region.new(DPolygon.ellipse(DBox.new(-outer_r, -outer_r, outer_r, outer_r), 256).to_itype(dbu))
slots = Region.new
n = (in_r / pitch).ceil + 1
open = 0
(-n..n).each do |j|
  x = j * pitch
  far = x.abs + slot / 2.0
  next if far >= in_r
  half = Math.sqrt(in_r * in_r - far * far)
  next if 2.0 * half < slot
  slots.insert(DBox.new(x - slot / 2.0, -half, x + slot / 2.0, half).to_itype(dbu))
  open += 1
end
ref = disc - slots

x = a ^ ref
t = (tol / dbu).round
real = t > 0 ? x.sized(-t).sized(t) : x
puts "ours: #{ours} [#{cell}]  bar #{bar} um, slot #{slot} um, #{open} open slots in the reference"
puts format("layer 2: ours %.1f um2 (%d merged polygons), reference %.1f um2", a.area * dbu**2, a.count, ref.area * dbu**2)
puts format("XOR %.4f um2 in %d pieces; after removing < %.3f um slivers: %.4f um2 in %d",
            x.area * dbu**2, x.count, 2 * tol, real.area * dbu**2, real.count)
xo = Layout.new; xo.dbu = dbu
xo.create_cell("XOR").shapes(xo.layer(102, 0)).insert(x)
opt = SaveLayoutOptions.new
opt.gds2_max_vertex_count = 4000
xo.write(out, opt)
puts real.is_empty? ? "MATCH (within tolerance)" : "DIFFERENCES FOUND - open #{out} in KLayout"
