$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Drawing

function Stamp($image, $left, $top, $rows) {
    foreach ($row in $rows) {
        for ($x=0; $x -lt $row.Length; $x++) {
            $key = [string]$row[$x]
            if ($key -ne '.') { $image.SetPixel(($left+$x), $top, $palette[$key]) }
        }
        $top++
    }
}
$palette = @{}
@{H='59463c';G='886c54';I='ab8967';S='fbceb1';B='f4a0a0';E='372b2a';P='e6d3b3';Q='c4ae8a';F='715440';L='61443a'}.GetEnumerator() | ForEach-Object {
    $palette[$_.Key] = [Drawing.ColorTranslator]::FromHtml("#$($_.Value)")
}
$sets = @(Get-ChildItem $PSScriptRoot -Filter 'resident_*_idle.png' | Sort-Object Name)
if ($sets.Count -ne 12) { throw 'Expected 12 standing references' }
$preview = [Drawing.Bitmap]::new(176, (24*$sets.Count))
$canvas = [Drawing.Graphics]::FromImage($preview)
$canvas.Clear([Drawing.ColorTranslator]::FromHtml('#1f2a3a'))
$row = 0
foreach ($file in $sets) {
    $prefix = $file.BaseName -replace '_idle$',''
    $female = $prefix -like 'resident_female_*'
    $idle = [Drawing.Bitmap]::new($file.FullName)
    $palette.T = $idle.GetPixel(6,14)
    $palette.D = $idle.GetPixel(5,14)
    $canvas.DrawImage($idle,[Drawing.Rectangle]::new(0,$row,16,24),0,0,16,24,[Drawing.GraphicsUnit]::Pixel)
    $idle.Dispose()
    $column = 16
    foreach ($tag in 'dropped_lie','nap') {
        $nap = $tag -eq 'nap'
        $count = if ($nap) {2} else {3}
        $sheet = [Drawing.Bitmap]::new((32*$count),16)
        for ($i=0; $i -lt $count; $i++) {
            $left = 32*$i
            $brace = !$nap -and $i -eq 2
            $lift = if ($brace) {3} elseif ($nap -and $i -eq 1) {1} else {0}
            # Bent knees extend right, with both shoes tucked back to the center.
            Stamp $sheet ($left+14) 7 @('......PPPP','....PPPPPPQ','...PPPPQQQQ','......QQQQQ','....PPPPQQ','..QQQQQQQ','.FFFFQQQ','FFFFLL','LLLL')
            if ($female) { Stamp $sheet ($left+17) 7 @('...GGGGG','..GGGGGGG','.GGIGGGGGG','GGGGGGGHHH','HHHHHHHHH') }
            Stamp $sheet ($left+11) (6-$lift) @('...TTTT','..TTTTTTT','.TTTTTTTTD','TTTTTDTTDD','DTTTTDDDDD','.DDDDDDDD')
            Stamp $sheet ($left+2) (4-$lift) @('...GGGGHH','..GGIIGGGHH','.GGGGGGGGGHH','HHGGGHHGGGHH','HHHHHHHHHHHH','HHHSSSSSSHSH','.HHSSSSSSSSH','..HSSSBSSSS','...SSSSSSS','.....SSSS')
            if ($female) { Stamp $sheet ($left+2) (5-$lift) @('..TD','..DT','..HH','.GHH','.HHH') }
            if ($nap) {
                Stamp $sheet ($left+5) (11-$lift) @('EE..EE')
                Stamp $sheet ($left+5) 13 @('..SSSSSDDD','SSSSSSDDD')
            } elseif ($brace) {
                Stamp $sheet ($left+5) 7 @('E...E')
                Stamp $sheet ($left+10) 8 @('..TDD','..DDD','..SS','..SS','.SSS','SSSS')
            } else {
                Stamp $sheet ($left+3) 10 @('HHHHHHGG','HHHHHHH')
                Stamp $sheet ($left+1+$i) 12 @('...SSSSDDDD','SSSSSSSSDD','.SSSSSS')
            }
        }
        $path = Join-Path $PSScriptRoot ("${prefix}_${tag}.png")
        $sheet.Save($path,[Drawing.Imaging.ImageFormat]::Png)
        $canvas.DrawImageUnscaled($sheet,$column,($row+8))
        $column += $sheet.Width
        $sheet.Dispose()
        $saved = [Drawing.Bitmap]::new($path)
        if ($saved.Size -ne [Drawing.Size]::new((32*$count),16)) { throw $path }
        for ($i=0; $i -lt $count; $i++) {
            if ($saved.GetPixel((32*$i),0).A -ne 0 -or $saved.GetPixel((32*$i+16),15).A -ne 255) { throw $path }
        }
        $saved.Dispose()
    }
    $row += 24
}
$canvas.Dispose()
$large = [Drawing.Bitmap]::new(($preview.Width*4),($preview.Height*4))
$g = [Drawing.Graphics]::FromImage($large)
$g.InterpolationMode = 'NearestNeighbor'
$g.PixelOffsetMode = 'Half'
$g.DrawImage($preview,0,0,$large.Width,$large.Height)
$g.Dispose()
$large.Save("$PSScriptRoot/preview_lie_4x.png",[Drawing.Imaging.ImageFormat]::Png)
$large.Dispose()
$preview.Dispose()
Write-Output 'Verified 12 dropped_lie and 12 nap sheets.'
