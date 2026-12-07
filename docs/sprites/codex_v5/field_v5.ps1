# Rebuild the two Field states and their 4x comparison with the v5 house.
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Drawing
$palette = @{}
@{
    furrow='79553f'; earth='9c6845'; soil='ac855d'; dust='caa678'
    umber='61443a'; root='675d38'; leaf='71824b'; tip='aac074'
    reed='b17a46'; hay='d7a65e'; straw='f4cf84'
}.GetEnumerator() | ForEach-Object {
    $palette[$_.Key] = [Drawing.ColorTranslator]::FromHtml('#' + $_.Value)
}
function Pixel($x, $y, $tone) {
    $sprite.SetPixel($x, $y, $palette[$tone])
}
function Draw-Crop($x, $y, $mature, $variant) {
    Pixel $x $y root
    Pixel ($x-1) ($y-1) leaf
    Pixel ($x-1) ($y-2) leaf
    Pixel ($x-2) ($y-2) tip
    Pixel $x ($y-1) leaf
    Pixel ($x+1) ($y-2) leaf
    Pixel ($x+1) ($y-1) root
    Pixel ($x+2) ($y-2-($variant % 2)) tip
    if ($mature) {
        $height = 5 + ($variant % 3)
        for ($i=2; $i -le $height; $i++) { Pixel $x ($y-$i) hay }
        $head = $y - $height
        Pixel $x ($head-1) straw
        Pixel ($x-1) $head hay
        Pixel ($x-1) ($head+1) reed
        Pixel ($x+1) ($head+1) straw
        Pixel ($x+1) ($head+2) hay
        Pixel ($x-1) ($head+2) reed
        Pixel ($x+2) ($y-3) leaf
        Pixel ($x+3) ($y-4) tip
    }
}
function Save-Field($name, $mature) {
    $sprite = [Drawing.Bitmap]::new(56,40)
    try {
        # Each two scanlines advance one pixel toward the front left.
        for ($y=10; $y -le 38; $y++) {
            $left = 1 + [math]::Floor((38-$y)/2)
            for ($u=0; $u -lt 40; $u++) {
                $phase = ($y-10) % 8
                $tone = @('furrow','earth','soil','soil','soil','earth','earth','furrow')[$phase]
                $grain = ($u*17 + $y*13 + [math]::Floor($u/5)*7) % 31
                if ($phase -in 2,3,4 -and $grain -lt 5) { $tone='dust' }
                if ($phase -in 5,6 -and $grain -lt 7) { $tone='furrow' }
                Pixel ($left+$u) $y $tone
            }
            Pixel ($left+40) $y umber
        }
        for ($x=1; $x -le 40; $x++) { Pixel $x 39 furrow }
        for ($row=0; $row -lt 4; $row++) {
            $y = 13 + 8*$row
            for ($plant=0; $plant -lt 5; $plant++) {
                $variant = ($plant + 2*$row) % 3
                $x = 17 - 4*$row + 7*$plant + ($row % 2)
                Draw-Crop $x ($y+($variant % 2)) $mature $variant
            }
        }
        $sprite.Save((Join-Path $PSScriptRoot $name), [Drawing.Imaging.ImageFormat]::Png)
    } finally { $sprite.Dispose() }
}
Save-Field 'field.png' $true
Save-Field 'field_growing.png' $false

$files = 'house.png','field.png','field_growing.png'
$tiles = @()
$preview = [Drawing.Bitmap]::new(192*4, 54*3*4)
try {
    foreach ($file in $files) { $tiles += [Drawing.Bitmap]::new((Join-Path $PSScriptRoot $file)) }
    $g = [Drawing.Graphics]::FromImage($preview)
    try {
        $g.InterpolationMode = [Drawing.Drawing2D.InterpolationMode]::NearestNeighbor
        $g.PixelOffsetMode = [Drawing.Drawing2D.PixelOffsetMode]::Half
        $row = 0
        foreach ($hex in '#d8d8d8','#1f2a3a','#4a6a3a') {
            $brush = [Drawing.SolidBrush]::new([Drawing.ColorTranslator]::FromHtml($hex))
            try { $g.FillRectangle($brush,0,$row*216,768,216) } finally { $brush.Dispose() }
            for ($i=0; $i -lt $tiles.Count; $i++) {
                $tile = $tiles[$i]
                $x = 64*$i + (64-$tile.Width)/2
                $y = 54*$row + 49 - $tile.Height
                $g.DrawImage($tile, [Drawing.Rectangle]::new(4*$x,4*$y,4*$tile.Width,4*$tile.Height))
            }
            $row++
        }
    } finally { $g.Dispose() }
    $preview.Save((Join-Path $PSScriptRoot 'preview_field_4x.png'), [Drawing.Imaging.ImageFormat]::Png)
} finally {
    foreach ($tile in $tiles) { $tile.Dispose() }
    $preview.Dispose()
}
