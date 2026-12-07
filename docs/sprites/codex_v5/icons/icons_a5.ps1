$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Drawing
$png = [Drawing.Imaging.ImageFormat]::Png
function Draw-Pixels($graphics, $bitmap, $x, $y, $w, $h) {
    $graphics.InterpolationMode = 'NearestNeighbor'
    $graphics.PixelOffsetMode = 'Half'
    $rect = [Drawing.Rectangle]::new($x,$y,$w,$h)
    $graphics.DrawImage($bitmap,$rect,0,0,$bitmap.Width,$bitmap.Height,[Drawing.GraphicsUnit]::Pixel)
}

$scene = [Drawing.Bitmap]::new(64,64)
$g = [Drawing.Graphics]::FromImage($scene)
foreach ($part in @(@('hut',0,1,59,53),@('hearth_1',30,34,34,29))) {
    $source = [Drawing.Bitmap]::new("$PSScriptRoot/../$($part[0]).png")
    Draw-Pixels $g $source $part[1] $part[2] $part[3] $part[4]
    $source.Dispose()
}
$g.Dispose()
$large = [Drawing.Bitmap]::new(1024,1024)
$g = [Drawing.Graphics]::FromImage($large)
Draw-Pixels $g $scene 0 0 1024 1024
$g.Dispose()
$large.Save("$PSScriptRoot/app_icon_1024.png",$png)
$large.Dispose()

$palette = @{ k='#3e3537'; y='#edc781'; w='#bc8b67'; l='#bec0b5'; s='#838988'; a='#79a19c'; g='#567478' }
$patterns = [ordered]@{
    harvest = @('..yk..kk.','kyyk...lk','.yyk...lk','kyyk..klk','.ywk.kllk','..wkkllk.','..wklsk..','..kwkk...','.kwk.....')
    cook = @('..s...s..','...l.l...','....kk...','..kklsk..','.kllllsk.','kkaggggkk','.kaagggk.','..kgggk..','...kkk...')
}
$preview = [Drawing.Bitmap]::new(320,144)
$g = [Drawing.Graphics]::FromImage($preview)
$g.Clear([Drawing.ColorTranslator]::FromHtml('#1f2a3a'))
Draw-Pixels $g $scene 8 8 128 128
$scene.Dispose()
$left = 160
foreach ($name in $patterns.Keys) {
    $icon = [Drawing.Bitmap]::new(9,9)
    for ($y=0; $y -lt 9; $y++) {
        $line = $patterns[$name][$y]
        if ($line.Length -ne 9) { throw "Invalid row in $name" }
        for ($x=0; $x -lt 9; $x++) {
            $key = [string]$line[$x]
            if ($key -ne '.') { $icon.SetPixel($x,$y,[Drawing.ColorTranslator]::FromHtml($palette[$key])) }
        }
    }
    $icon.Save("$PSScriptRoot/icon_act_$name.png",$png)
    $white = [Drawing.Brushes]::White
    $g.FillRectangle($white,($left+4),40,52,52)
    $g.FillRectangle($white,$left,44,60,44)
    $g.FillRectangle($white,($left+12),92,12,4)
    $g.FillRectangle($white,($left+12),96,8,4)
    $g.FillRectangle($white,($left+12),100,4,4)
    Draw-Pixels $g $icon ($left+12) 48 36 36
    $icon.Dispose()
    $left += 80
}
$g.Dispose()
$preview.Save("$PSScriptRoot/preview_icons_a5_4x.png",$png)
$preview.Dispose()
