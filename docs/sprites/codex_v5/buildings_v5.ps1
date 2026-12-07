# Integer-coordinate sprites. Positive depth is (+1,-2).
param([switch]$HallOnly)
$ErrorActionPreference='Stop'
Add-Type -AssemblyName System.Drawing
$out=$PSScriptRoot
$refs=Split-Path $out
$colors=@{
 ink='473638'; dark='61443a'; wood='9c6845'; grain='bf8854'; heart='dfae72'
 mud='c39a70'; wall='e2bf8c'; lime='f4d9a5'; reed='b17a46'; hay='d7a65e'; straw='f4cf84'
 joint='56545a'; slate='6c777c'; tile='879698'; edge='b2b8aa'; rock='97978a'; light='cdc6ac'
 pane='527779'; sky='98bcb1'; red='a25542'; copper='ce8152'; coal='593e3a'
 fire='e57839'; gold='ffb849'; hot='ffe99b'; soil='ac855d'; dust='caa678'
}
$brush=@{}
foreach ($k in $colors.Keys) {
 $brush[$k]=[Drawing.SolidBrush]::new([Drawing.ColorTranslator]::FromHtml('#'+$colors[$k]))
}
function Rect($x,$y,$w,$h,$c){ $g.FillRectangle($brush[$c],$x,$y,$w,$h) }
function Line($x,$y,$u,$v,$c){
 $pen=[Drawing.Pen]::new($brush[$c])
 try {$g.DrawLine($pen,$x,$y,$u,$v)} finally {$pen.Dispose()}
}
function Poly($coords,$c){
 $points=for($i=0;$i -lt $coords.Count;$i+=2){[Drawing.Point]::new($coords[$i],$coords[$i+1])}
 $g.FillPolygon($brush[$c],[Drawing.Point[]]$points)
 $pen=[Drawing.Pen]::new($brush[$c])
 try {$g.DrawPolygon($pen,[Drawing.Point[]]$points)} finally {$pen.Dispose()}
}
function Box($x,$y,$w,$h,$d,$front,$top,$side){
 $r=$x+$w-1; $b=$y+$h-1; $t=$y-2*$d
 Poly @($x,$y,($x+$d),$t,($r+$d),$t,$r,$y) $top
 Poly @($r,$y,($r+$d),$t,($r+$d),($b-2*$d),$r,$b) $side
 Rect $x $y $w $h $front
}
function Window($x,$y){
 Rect $x $y 8 9 dark
 Rect ($x+1) ($y+1) 6 6 pane
 Line ($x+2) ($y+1) ($x+1) ($y+3) sky
 Rect ($x+4) ($y+1) 1 6 wood
 Rect ($x+1) ($y+4) 6 1 wood
 Rect ($x-1) ($y+8) 10 1 grain
}
function Hall {
 Box 4 41 57 17 5 wall lime dark
 Rect 4 54 57 4 rock
 foreach($x in 5,19,45,58){Rect $x 42 2 12 wood}
 Window 9 44
 Window 48 44
 Rect 25 42 16 15 dark
 Rect 27 44 12 12 wood
 Rect 33 44 1 12 dark
 Rect 31 49 1 2 heart
 Rect 35 49 1 2 heart
 Box 23 57 21 2 1 rock light slate
 Box 21 59 25 2 1 rock light slate
 Box 19 61 29 2 1 slate light joint
 # Hipped roof. Four staggered slate courses follow the taper.
 # Front and rear eave corners share the wall's (+5,-10) depth.
 Poly @(2,40,14,24,53,24,62,40) slate
 Poly @(53,24,67,30,62,40) joint
 Line 54 26 64 31 slate
 Line 57 31 63 34 slate
 for($row=0;$row -lt 4;$row++){
  $y=27+3*$row
  for($x=14-2*$row;$x -le 50+2*$row;$x+=5){
   Rect $x $y 4 1 tile
   Rect ($x+3) ($y-1) 1 1 joint
  }
 }
 Line 14 24 53 24 edge
 Line 62 41 67 31 dark
 Rect 2 40 61 2 dark
 Rect 3 40 59 1 grain
 Box 27 17 15 15 3 wall lime wood
 Rect 27 17 2 15 dark
 Rect 40 17 2 15 dark
 Rect 27 30 15 2 grain
 # Stepped circular clock, with separate hour and minute hands.
 Rect 31 19 7 9 dark
 Rect 30 20 9 7 dark
 Rect 32 20 5 7 lime
 Rect 31 21 7 5 lime
 Line 34 21 34 24 ink
 Line 34 24 36 24 ink
 Poly @(24,16,34,5,45,16) joint
 Poly @(25,15,34,6,35,15) tile
 Poly @(34,5,37,1,48,11,45,16) slate
 Line 25 16 45 16 grain
 Rect 34 2 1 4 copper
}
function House {
 Box 3 24 38 17 5 wall lime wood
 Rect 3 38 38 4 rock
 foreach($x in 4,20,38){Rect $x 25 2 13 wood}
 Window 8 28
 Rect 25 27 10 14 dark
 Rect 26 28 8 12 wood
 Rect 30 28 1 12 grain
 Rect 32 34 1 1 straw
 Rect 24 41 12 2 light
 # Ridge-to-eaves bundles curve down the broad sunlit slope.
 Poly @(1,26,20,11,25,1,6,16) reed
 Poly @(20,11,25,1,48,16,43,26) hay
 for($i=1;$i -lt 21;$i+=3){
  $x=24+$i; $y=2+[int][math]::Floor(15*$i/23)
  Line $x $y ($x-2) ($y+4) straw
  Line ($x-2) ($y+6) ($x-3) ($y+8) reed
 }
 Poly @(1,26,20,11,43,26) dark
 Poly @(5,24,20,13,39,24) wall
 Rect 19 14 2 11 wood
 Line 10 24 18 18 wood
 Line 22 18 33 24 wood
 Line 1 25 20 10 hay
 Line 20 10 43 25 straw
 Line 2 26 42 26 wood
}
function Workshop {
 Box 3 14 13 30 3 wood grain dark
 Box 2 12 15 4 4 joint tile slate
 Line 6 4 20 4 edge
 Rect 5 17 9 18 dark
 foreach($y in 18,22,26,30){Rect 6 $y 7 2 ink;Rect 6 $y 7 1 grain}
 Box 17 29 26 15 4 dark wood ink
 Rect 19 30 21 11 ink
 Rect 19 30 2 13 grain
 Rect 40 30 2 13 wood
 Rect 23 39 15 2 heart
 Rect 24 41 2 3 wood
 Rect 35 41 2 3 wood
 foreach($x in 26,31){Rect $x 31 1 4 edge;Rect ($x-1) 34 2 2 red}
 Box 15 27 29 4 5 red copper dark
 for($x=17;$x -lt 42;$x+=8){
  Poly @($x,27,($x+5),17,($x+8),17,($x+3),27) wall
  Rect $x 28 4 3 wall
 }
 Box 1 41 10 5 2 wood heart dark
 Rect 2 43 8 1 joint
}
function Hearth($phase){
 Box 1 21 27 8 6 joint rock slate
 for($j=0;$j -lt 2;$j++){
  for($x=2-3*$j;$x -lt 27;$x+=7){
   $a=[math]::Max(2,$x); $w=[math]::Min(27,$x+6)-$a
   Rect $a (22+3*$j) $w 2 rock
   Rect $a (22+3*$j) 1 1 light
  }
 }
 Poly @(5,20,9,12,30,12,26,20) coal
 Line 8 18 23 16 wood
 Line 13 16 23 19 red
 $dx=@(-2,0,2)[$phase]
 Poly @(10,17,9,11,13,14,(16+$dx),3,(18+$dx),9,21,12,24,7,23,14,26,13,23,18,16,19) fire
 Poly @(12,17,14,13,16,15,(17+$dx),9,20,15,23,13,21,17,17,18) gold
 Poly @(15,17,17,13,18,16,20,15,18,18) hot
 Rect (20+$dx) (4+$phase) 1 2 copper
}
function Stake($x,$y){
 Rect $x $y 3 8 dark
 Rect $x $y 2 7 grain
 Rect $x $y 2 1 heart
 Rect $x ($y+3) 3 1 wall
}
function Site {
 Poly @(2,25,11,8,44,7,48,12,40,27,29,28,19,26,7,28) soil
 # Footprint is pegged out in cord, open at the foreground.
 Stake 11 3
 Stake 43 2
 Line 13 6 26 8 dark
 Line 26 8 44 5 dark
 Line 13 5 26 7 straw
 Line 26 7 44 4 straw
 Line 4 22 12 6 straw
 Line 36 22 44 6 straw
 foreach($p in @(@(16,21),@(23,23),@(18,17))){
  $x,$y=$p
  Box $x $y 13 3 1 wood heart dark
  Rect $x $y 2 3 reed
  Rect ($x+1) ($y+1) 1 1 dark
 }
 Stake 3 20
 Stake 35 19
}
# Sparse paired pixels, constrained to the material underneath each mark.
# Longer grain runs follow timber, short mineral flecks break up masonry.
function Texture {
 $rules=@{wood=@('grain',3,10);wall=@('mud',1,22);rock=@('light',2,11);
  tile=@('edge',2,17);soil=@('dust',2,9);hay=@('straw',1,11);slate=@('tile',1,18)}
 $lookup=@{}
 foreach($k in $rules.Keys){$lookup[$brush[$k].Color.ToArgb()]=$rules[$k]}
 for($y=0;$y -lt $bmp.Height;$y++){
  for($x=0;$x -lt $bmp.Width;$x++){
   $id=$bmp.GetPixel($x,$y).ToArgb(); $r=$lookup[$id]
   if(!$r){continue}
   $hash=($x*73+$y*131+$x*$y*11)%997
   if($hash%$r[2] -ne 0){continue}
   for($i=0;$i -lt $r[1] -and $x+$i -lt $bmp.Width;$i++){
    if($bmp.GetPixel(($x+$i),$y).ToArgb() -ne $id){break}
    $bmp.SetPixel(($x+$i),$y,$brush[$r[0]].Color)
   }
  }
 }
}
foreach($name in 'hut','house','butchery','hearth_0','hearth_1','hearth_2','site'){
 if($HallOnly -and $name -ne 'hut'){continue}
 $w,$h=switch -Wildcard($name){hut{72;64} house{50;44} butchery{50;48} site{50;30} 'hearth_*'{36;30}}
 $bmp=[Drawing.Bitmap]::new($w,$h)
 $g=[Drawing.Graphics]::FromImage($bmp)
 try {
  switch -Wildcard($name){hut{Hall} house{House} butchery{Workshop} site{Site} 'hearth_*'{Hearth ([int]$name.Substring(7))}}
  $g.Flush()
  Texture
  $bmp.Save((Join-Path $out "$name.png"),[Drawing.Imaging.ImageFormat]::Png)
 } finally {$g.Dispose();$bmp.Dispose()}
}
# One column per generation, one band per background. Baselines match across columns.
if($HallOnly){
 foreach($paint in $brush.Values){$paint.Dispose()}
 return
}
$versions=@('codex_v3/B','codex_v4','codex_v5')
$labels=@('v3 B','v4','v5')
$backgrounds=@('d8d8d8','1f2a3a','4a6a3a')
$panel=218
$preview=[Drawing.Bitmap]::new(($panel*3),342)
$pg=[Drawing.Graphics]::FromImage($preview)
$font=[Drawing.Font]::new('Consolas',10,[Drawing.FontStyle]::Bold,[Drawing.GraphicsUnit]::Pixel)
$resident=[Drawing.Bitmap]::new((Join-Path $refs 'codex_v2/resident_male_timid_blue_idle.png'))
try {
 for($v=0;$v -lt 3;$v++){
  $left=$panel*$v
  $pg.FillRectangle($brush.ink,$left,0,$panel,15)
  $pg.DrawString($labels[$v],$font,$brush.lime,$left+5,1)
  for($b=0;$b -lt 3;$b++){
   $top=15+109*$b
   $bg=[Drawing.SolidBrush]::new([Drawing.ColorTranslator]::FromHtml('#'+$backgrounds[$b]))
   $pg.FillRectangle($bg,$left,$top,$panel,109)
   $bg.Dispose()
   foreach($item in @(@('hut',3,67),@('house',80,67),@('butchery',160,67),@('hearth_0',6,103),@('hearth_1',49,103),@('hearth_2',92,103),@('site',158,103))){
    $name,$x,$base=$item
    if($v -eq 0 -and $name -eq 'butchery'){
     $pg.DrawString('-',$font,$brush.wood,$left+$x+17,$top+$base-20)
     continue
    }
    $img=[Drawing.Bitmap]::new((Join-Path $refs ($versions[$v]+'/'+$name+'.png')))
    try {
     $pg.DrawImageUnscaled($img,$left+$x,$top+$base-$img.Height)
     if($name -eq 'house'){
      $dest=[Drawing.Rectangle]::new(($left+$x+$img.Width+1),($top+$base-24),16,24)
      $pg.DrawImage($resident,$dest,0,0,16,24,[Drawing.GraphicsUnit]::Pixel)
     }
    } finally {$img.Dispose()}
   }
  }
 }
 $preview.Save((Join-Path $out 'preview_buildings_1x.png'),[Drawing.Imaging.ImageFormat]::Png)
 $big=[Drawing.Bitmap]::new(($preview.Width*4),($preview.Height*4))
 $zoom=[Drawing.Graphics]::FromImage($big)
 try {
  $zoom.InterpolationMode=[Drawing.Drawing2D.InterpolationMode]::NearestNeighbor
  $zoom.PixelOffsetMode=[Drawing.Drawing2D.PixelOffsetMode]::Half
  $zoom.DrawImage($preview,[Drawing.Rectangle]::new(0,0,$big.Width,$big.Height),0,0,$preview.Width,$preview.Height,[Drawing.GraphicsUnit]::Pixel)
  $big.Save((Join-Path $out 'preview_buildings_4x.png'),[Drawing.Imaging.ImageFormat]::Png)
 } finally {$zoom.Dispose();$big.Dispose()}
} finally {
 $pg.Dispose();$preview.Dispose();$font.Dispose();$resident.Dispose()
 foreach($paint in $brush.Values){$paint.Dispose()}
}
