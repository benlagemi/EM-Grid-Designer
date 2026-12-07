# ======================================================================
#  Compare the wafer level of our GDS (layer-1 field with bridges and spokes,
#  layer-2 frame, alignment windows) with the Ruby mask output.
#
#    klayout_app.exe -b -r compare_wafer.rb -rd ours=wafer_ours.gds \
#      -rd ref=EM_Grid_Wafer_Mask2.gds [-rd field_r=1525] [-rd tol=0.01] \
#      [-rd exclude=x1,y1,x2,y2]   (um; e.g. the Ruby plate-label block)
#
#  Comparison region: the bounding box of our FRAME cell (hull box + pad)
#  minus every grid of our wafer (256-gon of radius field_r, grown by 1 um so
#  the grids' own content is left out; grids are compared with
#  compare_grid.rb). Both layers are merged and XORed; pieces narrower than
#  2 x tol are ignored and the remaining ones are listed by position.
# ======================================================================
include RBA

def arg(name, default = nil)
  v = eval("defined?($#{name}) ? $#{name} : nil")
  v.nil? || v.to_s.empty? ? default : v.to_s
end

ours    = arg("ours") or abort "missing -rd ours=<our wafer.gds>"
ref     = arg("ref")  or abort "missing -rd ref=<ruby wafer.gds>"
field_r = arg("field_r", "1525").to_f
tol     = arg("tol", "0.01").to_f
out     = arg("out", "xor_wafer.gds")
exclude = arg("exclude")&.split(",")&.map(&:to_f)

la = Layout.new; la.read(ours)
lb = Layout.new; lb.read(ref)
dbu = la.dbu
ta = la.top_cell
tb = lb.top_cell

frame = nil
grids = Region.new
disc = DPolygon.ellipse(DBox.new(-field_r - 1, -field_r - 1, field_r + 1, field_r + 1), 256).to_itype(dbu)
ta.each_inst do |inst|
  n = inst.cell.name
  frame = inst.bbox if n == "FRAME"
  grids.insert(disc.moved(inst.trans.disp.x, inst.trans.disp.y)) if n == "GRID"
end
abort "no FRAME cell in #{ours}" unless frame
region = Region.new(frame) - grids
if exclude
  region -= Region.new(DBox.new(*exclude).to_itype(dbu))
  puts format("excluding (%.0f, %.0f) - (%.0f, %.0f) um", *exclude)
end

# Only visit shapes outside the grids: iterate the wafer top cell, skipping
# the grid cells (the Ruby grid cells are GRID_*, ours GRID).
flat = lambda do |layout, top, ln|
  li = layout.find_layer(ln, 0)
  r = Region.new
  return r if li.nil?
  r += Region.new(top.shapes(li))
  top.each_inst do |inst|
    next if inst.cell.name.start_with?("GRID")
    r += Region.new(inst.cell.begin_shapes_rec(li)).transformed(inst.trans)
  end
  r & region
end

xo = Layout.new; xo.dbu = dbu
xtop = xo.create_cell("XOR")
t = (tol / dbu).round
ok = true
puts "ours: #{ours}   ref: #{ref}   region #{(region.area * dbu**2 / 1e6).round(1)} mm2"
[1, 2].each do |ln|
  a = flat.call(la, ta, ln).merged
  b = flat.call(lb, tb, ln).merged
  x = a ^ b
  real = x.sized(-t).sized(t)
  xtop.shapes(xo.layer(100 + ln, 0)).insert(x)
  puts format("layer %d: ours %.0f um2, ref %.0f um2; XOR %.3f um2 in %d pieces; wider than %.3f um: %.3f um2 in %d pieces",
              ln, a.area * dbu**2, b.area * dbu**2, x.area * dbu**2, x.count, 2 * tol, real.area * dbu**2, real.count)
  groups = Hash.new { |h, k| h[k] = [0, 0.0] }
  real.each do |p|
    c = p.bbox.center
    key = [(c.x * dbu / 1000).round, (c.y * dbu / 1000).round]
    groups[key][0] += 1
    groups[key][1] += p.area * dbu**2
  end
  groups.sort_by { |_, v| -v[1] }.first(12).each do |(gx, gy), (n, ar)|
    puts format("    near (%d, %d) mm: %d pieces, %.2f um2", gx, gy, n, ar)
  end
  ok &&= real.is_empty?
end
opt = SaveLayoutOptions.new
opt.gds2_max_vertex_count = 4000
xo.write(out, opt)
puts ok ? "MATCH (within tolerance)" : "DIFFERENCES FOUND - open #{out} in KLayout"
