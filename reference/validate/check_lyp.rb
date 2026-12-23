# Loads our GDSII and a .lyp in a KLayout layout view, prints what KLayout
# reads back for every layer (source, name, fill / frame colour, stipple) and
# saves a PNG, so the colours can be checked by eye too.
#
#   klayout_app.exe -b -r reference/validate/check_lyp.rb -rd gds=x.gds -rd lyp=x.lyp -rd png=x.png [-rd box=x1,y1,x2,y2]
#
# box (µm) zooms the image; default is the whole layout.
lv = RBA::LayoutView.new
lv.load_layout($gds, true)
lv.max_hier
ok = lv.load_layer_props($lyp)
puts "KLayout #{RBA::Application.instance.version}; load_layer_props: #{ok.inspect}"
it = lv.begin_layers
while !it.at_end?
  lp = it.current
  printf("layer %s  name '%s'  fill #%06x  frame #%06x  stipple %d  visible %s  valid %s\n",
         lp.source, lp.name, lp.fill_color & 0xffffff, lp.frame_color & 0xffffff, lp.dither_pattern, lp.visible?, lp.valid?)
  it.next
end
lv.set_config("background-color", "#ffffff")
if $box
  x1, y1, x2, y2 = $box.split(",").map(&:to_f)
  lv.zoom_box(RBA::DBox.new(x1, y1, x2, y2))
else
  lv.zoom_fit
end
lv.save_image($png, 1200, 900)
puts "image: #{$png}"
