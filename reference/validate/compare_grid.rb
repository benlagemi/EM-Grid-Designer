# ======================================================================
#  Compare one grid cell of our exported GDS against the Ruby scripts' output.
#  KLayout Ruby script, batch mode:
#
#    klayout -b -r compare_grid.rb \
#      -rd ours=x2_ours.gds -rd ours_cell=GRID \
#      -rd ref=EM_Grid_Wafer_Mask2.gds -rd ref_cell=GRID_X2 \
#      [-rd layers=1,2] [-rd r_split=1300] [-rd tol=0.01] [-rd out=xor.gds]
#
#  For each layer: flatten the cell, MERGE (our layer 2 is made of
#  overlapping shapes), XOR against the reference, and drop XOR slivers
#  narrower than 2 x tol (1 nm rounding noise).  Differences are reported
#  separately inside and outside r_split, because the Ruby grids carry a logo
#  and design-ID dots in the rim that our engine does not draw (yet).
#  The XOR is written to `out` (layers 101/0 and 102/0) for inspection.
# ======================================================================
include RBA

def arg(name, default = nil)
  v = eval("defined?($#{name}) ? $#{name} : nil")
  v.nil? || v.to_s.empty? ? default : v.to_s
end

ours      = arg("ours") or abort "missing -rd ours=<our.gds>"
ref       = arg("ref")  or abort "missing -rd ref=<ruby.gds>"
ours_cell = arg("ours_cell", "GRID")
ref_cell  = arg("ref_cell") or abort "missing -rd ref_cell=<e.g. GRID_X2>"
layers    = arg("layers", "1,2").split(",").map(&:to_i)
r_split   = arg("r_split")&.to_f
tol       = arg("tol", "0.01").to_f
out       = arg("out", "xor.gds")

la = Layout.new; la.read(ours)
lb = Layout.new; lb.read(ref)
abort "database units differ (#{la.dbu} vs #{lb.dbu})" if (la.dbu - lb.dbu).abs > 1e-12
dbu = la.dbu
ca = la.cell(ours_cell) or abort "cell #{ours_cell} not found in #{ours}"
cb = lb.cell(ref_cell)  or abort "cell #{ref_cell} not found in #{ref}"

def merged(layout, cell, layer)
  li = layout.find_layer(layer, 0)
  return Region.new if li.nil?
  r = Region.new(cell.begin_shapes_rec(li))
  r.merged_semantics = true
  r.merge
end

split = nil
if r_split
  split = Region.new(DPolygon.ellipse(DBox.new(-r_split, -r_split, r_split, r_split), 2048).to_itype(dbu))
end

xor_out = Layout.new
xor_out.dbu = dbu
top = xor_out.create_cell("XOR")
t = (tol / dbu).round
ok = true

puts "ours: #{ours} [#{ours_cell}]   ref: #{ref} [#{ref_cell}]   tol #{tol} um"
layers.each do |ln|
  t0 = Time.now
  a = merged(la, ca, ln)
  b = merged(lb, cb, ln)
  x = a ^ b
  real = t > 0 ? x.sized(-t).sized(t) : x
  top.shapes(xor_out.layer(100 + ln, 0)).insert(x)
  area = lambda { |r| r.area * dbu * dbu }
  puts format("layer %d: ours %.1f um2 (%d polygons merged), ref %.1f um2 (%d)  [%.1f s]",
              ln, area.call(a), a.count, area.call(b), b.count, Time.now - t0)
  puts format("         raw XOR %.4f um2 in %d pieces; after removing < %.3f um slivers: %.4f um2 in %d pieces",
              area.call(x), x.count, 2 * tol, area.call(real), real.count)
  if split
    inside, outside = real & split, real - split
    puts format("         inside r=%.1f: %.4f um2 (%d)   outside: %.4f um2 (%d)",
                r_split, area.call(inside), inside.count, area.call(outside), outside.count)
    ok &&= inside.is_empty?
  else
    ok &&= real.is_empty?
  end
end
opt = SaveLayoutOptions.new
opt.gds2_max_vertex_count = 4000
xor_out.write(out, opt)
puts ok ? "MATCH (within tolerance#{split ? ' inside r_split' : ''})" : "DIFFERENCES FOUND - open #{out} in KLayout"
