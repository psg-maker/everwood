# Each character is a native pixel. Colors come from codex_v3/B materials and residents.
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Drawing
$palette = @{
    k='#3e3537'; s='#838988'; l='#bec0b5'; w='#bc8b67'; y='#edc781'
    r='#bd5543'; p='#edab99'; f='#fbceb1'; t='#d59e84'; a='#79a19c'; g='#567478'
}
$patterns = [ordered]@{
    build = @('...kk....','..kllk...','..klssk..','...ksssk.','...kwksk.','..kwk.k..','.kwk.....','kwk......','.k.......')
    eat = @('.........','...kkkk..','..kppprk.','.kprrrprk','kprrrprrk','krrrrrrrk','.krrrrrk.','..kkkkk..','.........')
    rest = @('kkkkkk...','.lllkk...','...kk....','..kk.....','.kk......','kkkkkk...','......kkk','.......k.','......kkk')
    talk = @('.........','.........','.........','.kk.kk.kk','.kk.kk.kk','.........','.........','.........','.........')
    explore = @('.kkk.....','.kwrkkk..','.kwprrrkk','.kwrrrrk.','.kwkkkk..','.kwk.....','.kwk.....','.kwk.....','.kkk.....')
    herd = @('...kkkk..','..kyywwk.','..kwkkwk.','..kk.kwk.','.....kwk.','....kwk..','....kwk..','...kwk...','...kk....')
    feed = @('....kk...','...kyyk..','.kk.kyk..','kyyk.kk..','.kyk..kk.','..kk.kyyk','...kk.kyk','..kyyk.kk','...kkk...')
    carry = @('.........','...kkk...','..kprrk..','.kprrrrk.','..krrrkkk','kk.kkkftk','kfkffftk.','kfffftk..','kkkkkk...')
    home = @('....k....','...krk...','..kprrk..','.kprrrrk.','kkrrrrrkk','.kyyyywk.','.kykkywk.','.kykwywk.','.kkkkkkk.')
    childcare = @('...kkk...','..kwywk..','.kfffffk.','kfffffffk','kfkfffkfk','kpfffffpk','.kftktfk.','..kfffk..','...kkk...')
    shelter = @('...kkk...','...kyk...','...kyk...','...kyk...','...kwk...','...kkk...','.........','...kyk...','...kkk...')
    near = @('.kkk.....','kfffk.kk.','kftfk.kfk','.kkk.kftk','.kaak.kk.','kaaakkrpk','kgaakkrpk','kggakkrrk','kkkkkkkkk')
    graze = @('....k....','.k..kk..k','kak.kakk.','.kak.kak.','..kakkak.','k..kaagk.','kakkagk..','.kagggk..','..kkkkk..')
}
$colors = @{}
foreach ($key in $palette.Keys) { $colors[$key] = [Drawing.ColorTranslator]::FromHtml($palette[$key]) }
$backgrounds = '#d8d8d8','#1f2a3a','#4a6a3a'
$cellWidth = 30
$cellHeight = 22
$preview = [Drawing.Bitmap]::new(($patterns.Count*$cellWidth*4),($backgrounds.Count*$cellHeight*4))
$graphics = [Drawing.Graphics]::FromImage($preview)
$graphics.InterpolationMode = 'NearestNeighbor'
$graphics.PixelOffsetMode = 'Half'
$font = [Drawing.Font]::new('Consolas',14,[Drawing.FontStyle]::Regular,[Drawing.GraphicsUnit]::Pixel)
$format = [Drawing.StringFormat]::new()
$format.Alignment = 'Center'
try {
    for ($row=0; $row -lt $backgrounds.Count; $row++) {
        $background = [Drawing.SolidBrush]::new([Drawing.ColorTranslator]::FromHtml($backgrounds[$row]))
        try { $graphics.FillRectangle($background,0,($row*$cellHeight*4),$preview.Width,($cellHeight*4)) }
        finally { $background.Dispose() }
    }
    $column = 0
    foreach ($name in $patterns.Keys) {
        $icon = [Drawing.Bitmap]::new(9,9)
        try {
            for ($y=0; $y -lt 9; $y++) {
                $line = $patterns[$name][$y]
                if ($line.Length -ne 9) { throw "Invalid width in $name row $y" }
                for ($x=0; $x -lt 9; $x++) {
                    $key = [string]$line[$x]
                    if ($key -eq '.') { continue }
                    $icon.SetPixel($x,$y,$colors[$key])
                }
            }
            $icon.Save("$PSScriptRoot/act_$name.png",[Drawing.Imaging.ImageFormat]::Png)
            for ($row=0; $row -lt $backgrounds.Count; $row++) {
                $left = 4*($column*$cellWidth+7)
                $top = 4*($row*$cellHeight+1)
                $white = [Drawing.Brushes]::White
                $graphics.FillRectangle($white,($left+4),$top,52,52)
                $graphics.FillRectangle($white,$left,($top+4),60,44)
                $graphics.FillRectangle($white,($left+12),($top+52),12,4)
                $graphics.FillRectangle($white,($left+12),($top+56),8,4)
                $graphics.FillRectangle($white,($left+12),($top+60),4,4)
                $dest = [Drawing.Rectangle]::new(($left+12),($top+8),36,36)
                $graphics.DrawImage($icon,$dest,0,0,9,9,[Drawing.GraphicsUnit]::Pixel)
                $label = if ($row -eq 0) { [Drawing.Brushes]::Black } else { $white }
                $point = [Drawing.PointF]::new(($left+30),($top+64))
                $graphics.DrawString($name,$font,$label,$point,$format)
            }
        } finally { $icon.Dispose() }
        $column++
    }
    $preview.Save("$PSScriptRoot/preview_icons_4x.png",[Drawing.Imaging.ImageFormat]::Png)
} finally { $format.Dispose(); $font.Dispose(); $graphics.Dispose(); $preview.Dispose() }
