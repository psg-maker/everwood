$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Drawing,PresentationCore,WindowsBase
$src = (Resolve-Path "$PSScriptRoot/../../../../app/src/assets/residents").Path
$tags = [ordered]@{idle=4;walk=2;build=6;feed=6;carry=6;talk=6;childcare=6;lifted=4;dropped=5;nap=2;sit=3;rub_head=4;kick=4;pat=4;dust_off=4}
function Color($hex) { [Drawing.ColorTranslator]::FromHtml("#$hex") }
$ink = @{}
@{H='59463c';G='886c54';I='ab8967';S='fbceb1';B='f4a0a0';E='372b2a';P='e6d3b3';Q='c4ae8a';K='927358';F='715440';L='61443a'}.GetEnumerator() | ForEach-Object { $ink[$_.Key]=Color $_.Value }
function Stamp($frame,$left,$top,$rows) {
    foreach ($row in $rows) {
        for ($x=0;$x -lt $row.Length;$x++) {
            $key=[string]$row[$x]
            if ($key -ne '.') { $frame.SetPixel(($left+$x),$top,$ink[$key]) }
        }
        $top++
    }
}
# Ground poses share one sole line. The hair, cheek and folded arms are drawn in profile.
function Ground($frame,$tag,$i,$female) {
    $brace=$tag -eq 'dropped' -and $i -eq 2
    $asleep=$tag -eq 'nap'
    $top=17
    if ($brace) { $top=15 }
    if ($asleep -and $i -eq 1) { $top=16 }
    Stamp $frame 1 $top @('.GGHH','GIGHHH','HHHSSS','HHSSSS','.SSBSS')
    if ($female) { Stamp $frame 1 $top @('..TDT','...T.','H....','H....','HH...') }
    if ($asleep) { Stamp $frame 5 ($top+3) @('EE') }
    elseif ($brace) { Stamp $frame 5 ($top+2) @('E') }
    else { Stamp $frame 3 ($top+2) @('HHHG','HHH.') }
    $leg=if($female){'K'}else{'P'}
    $rise=if($brace){2}elseif($asleep){1}else{0}
    Stamp $frame 6 (20-$rise-[int]($asleep -and $i -eq 1)) @('.TTT','TTTDT','DTTDD')
    Stamp $frame 10 21 @(($leg*3+'F'),($leg*4+'F'),('.'+$leg+'FFF'))
    if ($brace) { Stamp $frame 5 20 @('DD','SS','SS','SSS') }
    elseif ($asleep) { Stamp $frame 3 22 @('SSSDD','.SSS.') }
    else { Stamp $frame 0 22 @(('SSS' + ('D' * (4+$i))),'.SSS') }
}
$sequence=@{build=0,1,2,3,1,0; feed=0,1,2,2,3,0; carry=0,1,1,0,3,3; talk=0,1,2,2,3,0; childcare=0,1,1,0,3,3}
$dip=@{build=0,1,0,1,0,1;feed=0,1,0,1,1,1;carry=1,1,0,0,1,0;talk=0,1,0,1,0,1;childcare=0,1,0,1,1,0}
$changes=@{'ff4a4a4a'=$ink.G;'ff6b5444'=$ink.K;'ff4e3c30'=(Color '755843');'ff2e2420'=$ink.F;'ff3a2a22'=$ink.L}
$examples=@('build','feed','carry','talk','childcare','lifted','dropped','nap')
$preview=[Drawing.Bitmap]::new(384,(96*$examples.Count))
$pg=[Drawing.Graphics]::FromImage($preview)
$pg.Clear((Color '1f2a3a'))
$pg.InterpolationMode='NearestNeighbor'
$pg.PixelOffsetMode='Half'
foreach ($item in Get-ChildItem $src -Filter '*_idle.png') {
    $prefix=$item.BaseName -replace '_idle$',''
    $female=$prefix -like 'resident_female_*'
    $idle=[Drawing.Bitmap]::new($item.FullName)
    $ink.T=$idle.GetPixel(6,14)
    $ink.D=$idle.GetPixel(5,14)
    foreach ($tag in $tags.Keys) {
        $sourceTag=if($tag -eq 'nap'){'idle'}else{$tag}
        $source=[Drawing.Bitmap]::new("$src/${prefix}_${sourceTag}.png")
        $count=$tags[$tag]
        $sheet=[Drawing.Bitmap]::new((16*$count),24)
        $g=[Drawing.Graphics]::FromImage($sheet)
        for ($i=0;$i -lt $count;$i++) {
            $frame=[Drawing.Bitmap]::new(16,24)
            if ($tag -eq 'nap' -or ($tag -eq 'dropped' -and $i -lt 3)) { Ground $frame $tag $i $female }
            else {
                $idx=$i
                $offset=0
                if ($sequence.ContainsKey($tag)) { $idx=$sequence[$tag][$i]; $offset=$dip[$tag][$i] }
                if ($tag -eq 'dropped') { $idx=if($i -eq 3){0}else{2} }
                for ($y=0;$y -lt 24;$y++) {
                    for ($x=0;$x -lt 16;$x++) {
                        $c=$source.GetPixel((16*$idx+$x),$y)
                        if (!$c.A) {continue}
                        $tx=$x; $ty=$y
                        if ($tag -eq 'lifted') {
                            $ty-=2
                            if ($y -lt 5) {$ty=$y-1}
                            if ($y -ge 19 -and (($x -lt 8) -eq ($i -in 0,1))) {
                                $tx+=if($x -lt 8){-1}else{1}
                                $ty-=1
                            }
                            if ($y -lt 19 -and $i -in 1,2){$tx++}
                        } elseif ($y -lt 21) {$ty+=$offset}
                        if ($tx -lt 0 -or $tx -ge 16 -or $ty -lt 0){continue}
                        if ($c.Name -eq 'ff1e1e1e') {
                            $c=if($x -in 4..11 -and $y -in 6..8){$ink.E}else{$ink.H}
                            if ($y -eq 2 -and $x -in 7,8){$c=$ink.G}
                        } elseif ($changes.ContainsKey($c.Name)) {$c=$changes[$c.Name]}
                        elseif ($c.ToArgb() -eq $ink.T.ToArgb() -and $x -eq 9 -and $y -in 15,16){$c=$ink.D}
                        $frame.SetPixel($tx,$ty,$c)
                    }
                }
                if ($tag -eq 'feed' -and $i -eq 3) {
                    # Advance the falling grain below the open palm.
                    $grain=Color 'e0c060'
                    for($y=22;$y -ge 17;$y--){foreach($x in 12..15){
                        if($frame.GetPixel($x,$y).ToArgb() -eq $grain.ToArgb()){
                            $frame.SetPixel($x,$y,[Drawing.Color]::Transparent)
                            $frame.SetPixel($x,($y+1),$grain)
                        }
                    }}
                }
            }
            $g.DrawImageUnscaled($frame,(16*$i),0)
            $frame.Dispose()
        }
        $g.Dispose(); $source.Dispose()
        $path=Join-Path $PSScriptRoot "${prefix}_${tag}.png"
        $sheet.Save($path,[Drawing.Imaging.ImageFormat]::Png)
        $row=[array]::IndexOf($examples,$tag)
        if ($row -ge 0 -and $prefix -eq @('resident_male_timid_blue','resident_female_kind_pink')[$row%2]) {
            $pg.DrawImage($sheet,[Drawing.Rectangle]::new(0,(96*$row),($sheet.Width*4),96),0,0,$sheet.Width,24,[Drawing.GraphicsUnit]::Pixel)
        }
        $sheet.Dispose()
    }
    $idle.Dispose()
}
$pg.Dispose()
$preview.Save("$PSScriptRoot/preview_residents_4x.png",[Drawing.Imaging.ImageFormat]::Png)
# Animate the same rows, holding the final pose on shorter strips.
$gif=[Windows.Media.Imaging.GifBitmapEncoder]::new()
foreach($i in 0..5){
    $page=[Drawing.Bitmap]::new(64,$preview.Height)
    $canvas=[Drawing.Graphics]::FromImage($page)
    for($row=0;$row -lt $examples.Count;$row++){
        $col=[Math]::Min($i,($tags[$examples[$row]]-1))
        $area=[Drawing.Rectangle]::new((64*$col),(96*$row),64,96)
        $canvas.DrawImage($preview,[Drawing.Rectangle]::new(0,(96*$row),64,96),$area,[Drawing.GraphicsUnit]::Pixel)
    }
    $canvas.Dispose()
    $memory=[IO.MemoryStream]::new()
    $page.Save($memory,[Drawing.Imaging.ImageFormat]::Png); $memory.Position=0
    $bmp=[Windows.Media.Imaging.BitmapFrame]::Create($memory,'PreservePixelFormat','OnLoad')
    $meta=[Windows.Media.Imaging.BitmapMetadata]::new('gif')
    $meta.SetQuery('/grctlext/Delay',[uint16]18)
    $gif.Frames.Add([Windows.Media.Imaging.BitmapFrame]::Create($bmp,$null,$meta,$null))
    $memory.Dispose(); $page.Dispose()
}
$file=[IO.File]::Create("$PSScriptRoot/preview_residents_4x.gif")
try {$gif.Save($file)} finally {$file.Dispose();$preview.Dispose()}
# Validate the saved strips, including an empty background and opaque art in each cell.
$files=@(Get-ChildItem $PSScriptRoot -Filter 'resident_*.png')
if($files.Count -ne 180){throw 'Expected 12 sets of 15 sheets'}
foreach($file in $files){
    if ($file.BaseName -notmatch '^resident_(male|female)_[a-z]+_[a-z]+_(.+)$'){throw $file.Name}
    $count=$tags[$Matches[2]]
    $img=[Drawing.Bitmap]::new($file.FullName)
    if($img.Width -ne 16*$count -or $img.Height -ne 24){throw $file.Name}
    for($i=0;$i -lt $count;$i++){
        $solid=0
        foreach($y in 0..23){foreach($x in 0..15){
            $alpha=$img.GetPixel((16*$i+$x),$y).A
            if($alpha -eq 255){$solid++}elseif($alpha -ne 0){throw $file.Name}
        }}
        if($solid -in 0,384){throw $file.Name}
    }
    $img.Dispose()
}
Write-Output "Verified $($files.Count) resident sheets."
