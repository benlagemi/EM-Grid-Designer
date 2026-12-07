# ======================================================================
#  Compare the alignment-mark windows of our wafer GDS with the Ruby output.
#  KLayout Ruby script, batch mode:
#
#    klayout_app.exe -b -r compare_marks.rb \
#      -rd ours=wafer_ours.gds -rd ref=EM_Grid_Wafer_Mask2.gds \
#      [-rd field_r=1525] [-rd grid_gap=100] [-rd tol=0.01] [-rd out=xor_marks.gds]
#
#  The comparison region is built here, independently of our engine:
#  the bounding box of each of our ALIGN_* cells (= the 3000 um window
#  square), minus a keep-out around every GRID instance of our wafer
#  (256-gon of radius field_r, sized by grid_gap, as the Ruby script does).
#  Both files are clipped to that region; layers 1 and 2 are merged and
#  XORed, ignoring slivers narrower than 2 x tol.
# ======================================================================
include RBA

def arg(name, default = nil)
  v = eval("defined?($#{name}) ? $#{name} : nil")
  v.nil? || v.to_s.empty? ? default : v.to_s
end

ours     = arg("ours") or abort "missing -rd ours=<our wafer.gds>"
ref      = arg("ref")  or abort "missing -rd ref=<ruby wafer.gds>"
field_r  = arg("field_r", "1525").to_f
grid_gap = arg("grid_gap", "100").to_f
tol      = arg("tol", "0.01").to_f
out      = arg("out", "xor_marks.gds")

la = Layout.new; la.read(ours)
lb = Layout.new; lb.read(ref)
dbu = la.dbu
abort "database units differ" if (dbu - lb.dbu).abs > 1e-12
ta = la.top_cell
tb = lb.top_cell

windows = Region.new
grids = []
ta.each_inst do |inst|
  name = inst.cell.name
  if name.start_with?("ALIGN_")
    windows.insert(inst.bbox)
  elsif name == "GRID"
    grids << inst.trans.disp
  end
end
abort "no ALIGN_* cells in #{ours}" if windows.is_empty?

disc = DPolygon.ellipse(DBox.new(-field_r, -field_r, field_r, field_r), 256).to_itype(dbu)
discs = Region.new
grids.each { |d| discs.insert(disc.moved(d.x, d.y)) }
region = windows - discs.sized((grid_gap / dbu).round)

puts "ours: #{ours}   ref: #{ref}"
puts format("%d windows, %d grids in ours; comparison area %.0f um2", windows.count, grids.size, region.area * dbu * dbu)

xo = Layout.new
xo.dbu = dbu
top = xo.create_cell("XOR")
t = (tol / dbu).round
ok = true
# Only visit shapes overlapping the windows (the wafers hold ~3e8 holes).
clipped = lambda do |layout, cell, ln|
  li = layout.find_layer(ln, 0)
  r = Region.new
  return r if li.nil?
  windows.each { |w| r += Region.new(cell.begin_shapes_rec_overlapping(li, w.bbox)) }
  r & region
end
[1, 2].each do |ln|
  a = clipped.call(la, ta, ln)
  b = clipped.call(lb, tb, ln)
  x = a ^ b
  real = t > 0 ? x.sized(-t).sized(t) : x
  top.shapes(xo.layer(100 + ln, 0)).insert(x)
  puts format("layer %d: ours %.1f um2, ref %.1f um2; XOR %.4f um2 in %d pieces, after removing < %.3f um slivers: %.4f um2 in %d",
              ln, a.area * dbu**2, b.area * dbu**2, x.area * dbu**2, x.count, 2 * tol, real.area * dbu**2, real.count)
  ok &&= real.is_empty?
end
opt = SaveLayoutOptions.new
opt.gds2_max_vertex_count = 4000
xo.write(out, opt)
puts ok ? "MATCH (within tolerance)" : "DIFFERENCES FOUND - open #{out} in KLayout"
