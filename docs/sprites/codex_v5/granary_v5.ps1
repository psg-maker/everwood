# Granary in the v5 wood and thatch palette. Coordinates are native pixels.
$ErrorActionPreference='Stop'
Add-Type -AssemblyName System.Drawing
$palette=@{}
@{ink='473638'; dark='61443a'; wood='9c6845'; grain='bf8854'; heart='dfae72'; reed='b17a46'; hay='d7a65e'; straw='f4cf84'; sack='c39a70'; seam='79553f'; light='e2bf8c'}.GetEnumerator() | ForEach-Object {
    $palette[$_.Key]=[Drawing.ColorTranslator]::FromHtml('#'+$_.Value)
}
function Band($x,$y,$width,$height,$tone) {
    for($j=$y;$j -lt $y+$height;$j++){
        for($i=$x;$i -lt $x+$width;$i++){ $sprite.SetPixel($i,$j,$palette[$tone]) }
    }
}
function Sack($x,$y) {
    $rows='  rw   ','   d   ','  lsw  ',' llsww ','llssssd','lssswdd','wsswwdd',' wwwdd '
    $colors=@{r='reed';w='wood';d='seam';l='light';s='sack'}
    foreach($row in $rows){
        for($i=0;$i -lt $row.Length;$i++){
            $c=[string]$row[$i]
            if($colors.ContainsKey($c)){Band ($x+$i) $y 1 1 $colors[$c]}
        }
        $y++
    }
}
function Save-Granary($name,$full) {
    $sprite=[Drawing.Bitmap]::new(40,40)
    try {
        foreach($x in 5,25,32){
            $y=32
            if($x -eq 32){$y=22}
            Band $x $y 3 6 dark
            Band $x $y 1 5 grain
            Band ($x-1) ($y+2) 5 1 wood
        }
        Band 4 17 25 16 wood
        foreach($y in 20,24,28){Band 4 $y 25 1 grain; Band 6 ($y+1) 9 1 dark}
        for($k=0;$k -lt 5;$k++){
            $y=17-2*$k
            Band (29+$k) $y 1 16 dark
            foreach($offset in 4,8,12){Band (29+$k) ($y+$offset) 1 1 wood}
        }
        Band 4 32 25 2 dark
        Band 8 20 11 12 dark
        foreach($x in 9,12,15){Band $x 21 2 10 wood; Band $x 21 1 8 grain}
        foreach($y in 23,29){Band 9 $y 9 1 dark}
        Band 16 25 1 2 heart
        # Hipped straw cap with a short ridge and a darker receding end.
        for($y=5;$y -le 19;$y++){
            $step=$y-5
            $left=12-[math]::Floor(10*$step/14)
            $hip=26+[math]::Floor(4*$step/14)
            $right=30+[math]::Floor((19-$y)/2)
            Band $left $y ($hip-$left+1) 1 hay
            if($right -gt $hip){Band ($hip+1) $y ($right-$hip) 1 reed}
            for($x=$left;$x -le $hip;$x++){
                $fiber=($x+[math]::Floor($step/2))%7
                if($fiber -eq 1 -and $step%6 -lt 4){Band $x $y 1 1 straw}
                if($fiber -eq 4 -and $step%5 -ge 2){Band $x $y 1 1 reed}
            }
        }
        Band 12 5 25 1 straw
        Band 2 20 29 1 reed
        foreach($x in 3,8,12,19,25,28){Band $x 20 1 2 hay}
        Sack 21 27
        if($full){Sack 28 25; Sack 25 20; Sack 32 30}
        $sprite.Save((Join-Path $PSScriptRoot $name),[Drawing.Imaging.ImageFormat]::Png)
    } finally {$sprite.Dispose()}
}
Save-Granary 'granary.png' $false
Save-Granary 'granary_full.png' $true
$files = 'house.png','granary.png','granary_full.png','field.png'
$tiles = @()
$preview = [Drawing.Bitmap]::new(256*4, 54*3*4)
try {
    foreach ($file in $files) { $tiles += [Drawing.Bitmap]::new((Join-Path $PSScriptRoot $file)) }
    $g = [Drawing.Graphics]::FromImage($preview)
    try {
        $g.InterpolationMode = [Drawing.Drawing2D.InterpolationMode]::NearestNeighbor
        $g.PixelOffsetMode = [Drawing.Drawing2D.PixelOffsetMode]::Half
        $row = 0
        foreach ($hex in '#d8d8d8','#1f2a3a','#4a6a3a') {
            $brush = [Drawing.SolidBrush]::new([Drawing.ColorTranslator]::FromHtml($hex))
            try { $g.FillRectangle($brush,0,$row*216,1024,216) } finally { $brush.Dispose() }
            for ($i=0; $i -lt $tiles.Count; $i++) {
                $tile = $tiles[$i]
                $x = 64*$i + (64-$tile.Width)/2
                $y = 54*$row + 49 - $tile.Height
                $g.DrawImage($tile, [Drawing.Rectangle]::new(4*$x,4*$y,4*$tile.Width,4*$tile.Height))
            }
            $row++
        }
    } finally { $g.Dispose() }
    $preview.Save((Join-Path $PSScriptRoot 'preview_granary_4x.png'), [Drawing.Imaging.ImageFormat]::Png)
} finally {
    foreach ($tile in $tiles) { $tile.Dispose() }
    $preview.Dispose()
}

