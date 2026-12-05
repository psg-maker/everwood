# Run in PowerShell on Windows. All outputs are relative to this script.
$ErrorActionPreference='Stop'
Add-Type -AssemblyName System.Drawing
. "$PSScriptRoot/models.ps1"
. "$PSScriptRoot/sprites.ps1"
. "$PSScriptRoot/baby.ps1"
$wardrobe=(Get-Content -Raw -Encoding utf8 "$PSScriptRoot/../../../core/tbox/presentation.json" | ConvertFrom-Json).personalities
$colors=@{}
function Ink([string]$hex){
    if(!$colors.ContainsKey($hex)){$colors[$hex]=[Drawing.ColorTranslator]::FromHtml($hex)}
    $colors[$hex]
}
function Blit($dst,$src,[int]$x,[int]$y,[int]$zoom=1){
    $g=[Drawing.Graphics]::FromImage($dst)
    $g.InterpolationMode='NearestNeighbor'; $g.PixelOffsetMode='Half'
    $g.DrawImage($src,[Drawing.Rectangle]::new($x,$y,($src.Width*$zoom),($src.Height*$zoom)),0,0,$src.Width,$src.Height,[Drawing.GraphicsUnit]::Pixel)
    $g.Dispose()
}
function Save($img,$name){$img.Save("$PSScriptRoot/$name.png",[Drawing.Imaging.ImageFormat]::Png)}
function Canvas($w,$h,$bg){
    $img=[Drawing.Bitmap]::new($w,$h)
    if($bg){$g=[Drawing.Graphics]::FromImage($img);$g.Clear((Ink $bg));$g.Dispose()}
    $img
}
function Rect($img,$x,$y,$w,$h,$color){
    $g=[Drawing.Graphics]::FromImage($img);$br=[Drawing.SolidBrush]::new((Ink $color))
    $g.FillRectangle($br,[int]$x,[int]$y,[int]$w,[int]$h);$br.Dispose();$g.Dispose()
}
function Label($img,$x,$y,$str,$size=15,$color='#f4e6cd'){
    $g=[Drawing.Graphics]::FromImage($img);$g.TextRenderingHint='SingleBitPerPixelGridFit'
    $br=[Drawing.SolidBrush]::new((Ink $color));$font=[Drawing.Font]::new('Malgun Gothic',$size,[Drawing.FontStyle]::Bold,[Drawing.GraphicsUnit]::Pixel)
    $g.DrawString($str,$font,$br,[float]$x,[float]$y);$font.Dispose();$br.Dispose();$g.Dispose()
}
function Trim($img){
    $l=$img.Width;$r=0;$t=$img.Height;$b=0
    for($y=0;$y -lt $img.Height;$y++){for($x=0;$x -lt $img.Width;$x++){
        if($img.GetPixel($x,$y).A){$l=[math]::Min($l,$x);$r=[math]::Max($r,$x);$t=[math]::Min($t,$y);$b=[math]::Max($b,$y)}
    }}
    $img.Clone([Drawing.Rectangle]::new($l,$t,($r-$l+1),($b-$t+1)),$img.PixelFormat)
}
function Make-Assets($style){
    $a=@{}
    foreach($name in 'hut','house','site','pen'){
        $model=Draw-Model $name $style
        $a[$name]=Trim $model
        $model.Dispose()
    }
    $model=Draw-Model hearth $style
    $ring=Trim $model; $model.Dispose()
    $flames=@(
        @('....r....','....or...','..r.oo...','..oroor.r','..oooyroo','.rooyyyoo','.ooyyyyo.','..oyyyoo.','...ooo...'),
        @('......r..','.....or..','...r.oo..','...oroo..','.r.oooo..','.ooyyyor.','.ooyyyyoo','..oyyyoo.','...ooo...'),
        @('...r.....','...or....','...oor.r.','.r.ooy.o.','.oroyyoo.','.ooyyyoo.','..oyyyyor','..oyyyoo.','...ooo...')
    )
    foreach($f in 0..2){
        $fire=Canvas $ring.Width ($ring.Height+7)
        Blit $fire $ring 0 7
        Stamp $fire ([int]($ring.Width/2)-4) 3 $flames[$f] @{r='#c75e3e';o='#ef934b';y='#ffe098'}
        if($style -eq 'B'){Stamp $fire 13 9 @('yy') @{y='#fff0b3'}}
        $a["hearth_$f"]=$fire
    }
    $ring.Dispose()
    foreach($kind in 'cow','pig','hen'){$a[$kind]=Animal $kind $style}
    foreach($sex in 'male','female'){foreach($color in 'blue','red'){foreach($tones in 2,3){
        $a["${sex}_${color}_${tones}"]=Resident $sex $color $tones $style
    }}}
    $dir=New-Item -ItemType Directory -Force "$PSScriptRoot/$style"
    foreach($key in $a.Keys){Save $a[$key] "$style/$key"}
    $a
}
function At($img,$sprite,$x,$feet){Blit $img $sprite ($x-[math]::Floor($sprite.Width/2)) ($feet-$sprite.Height)}
$backs=@('#d8d8d8','#1f2a3a','#4a6a3a')
$sw=280;$sh=176
function Scene($a,$bg){
    $img=Canvas $sw $sh $bg
    At $img $a.hut 140 65; At $img $a.house 44 60; At $img $a.pen 236 86
    At $img $a.cow 237 44; At $img $a.pig 228 58; At $img $a.hen 246 58
    At $img $a.hearth_0 140 150
    At $img $a.male_blue_2 112 111; At $img $a.female_red_2 167 122
    $img
}
function Legacy($bg){
    $img=Canvas $sw $sh $bg; $x=140;$y=48
    Rect $img 116 40 48 24 '#7a5a3a'
    for($j=0;$j -lt 28;$j++){
        $w=[math]::Round(32*($j+0.5)/28); if($w){Rect $img ($x-$w) (12+$j) (2*$w) 1 '#a8743c'}
    }
    Rect $img 134 50 12 14 '#3a2a22';Rect $img 32 38 24 18 '#7a5a3a'
    foreach($dx in 203,267){Rect $img $dx 15 2 66 '#8a5a3a'}
    foreach($dy in 15,79){Rect $img 203 $dy 66 2 '#8a5a3a'}
    for($i=0;$i -lt 8;$i++){Rect $img ([math]::Round(140+9*[math]::Cos($i*.785))-2) ([math]::Round(144+5*[math]::Sin($i*.785))-2) 4 3 '#777777'}
    Rect $img 137 137 6 7 '#e8883a';Rect $img 139 140 2 4 '#f0d060'
    Label $img 124 152 '고기 0' 10 '#ffffff'
    foreach($v in @(@(237,44,24,16,'#f2f0ea','#3a2a22'),@(228,58,16,12,'#f0a8b0','#c07080'),@(246,58,10,10,'#fafafa','#d04848'))){
        $x=$v[0]-$v[2]/2;$y=$v[1]-$v[3]
        Rect $img $x ($y+2) $v[2] ($v[3]-4) $v[4];Rect $img ($x+$v[2]-5) $y 5 5 $v[5]
        Rect $img ($x+2) ($v[1]-2) 2 2 '#3a2a22';Rect $img ($x+$v[2]-5) ($v[1]-2) 2 2 '#3a2a22'
    }
    foreach($v in @(@('male_timid_blue',112,111),@('female_hot_red',167,122))){
        $old=[Drawing.Bitmap]::new("$PSScriptRoot/../codex_v2/resident_$($v[0])_idle.png")
        $frame=$old.Clone([Drawing.Rectangle]::new(0,0,16,24),$old.PixelFormat)
        At $img $frame $v[1] $v[2];$frame.Dispose();$old.Dispose()
    }
    $img
}
function Sample($a,$row,$on,$bg){
    $img=Canvas 112 53 $bg
    if($row -lt 2){
        $color=@('blue','red')[$row];$tones=2+[int]$on
        At $img $a["male_${color}_$tones"] 40 40; At $img $a["female_${color}_$tones"] 72 40
    }elseif($row -eq 2){
        if($on){
            $g=[Drawing.Graphics]::FromImage($img)
            $br=[Drawing.SolidBrush]::new([Drawing.Color]::FromArgb(72,42,35,42))
            foreach($v in @(@(6,39,16,4),@(34,37,39,8),@(82,39,23,4))){$g.FillEllipse($br,$v[0],$v[1],$v[2],$v[3])}
            $br.Dispose();$g.Dispose()
        }
        At $img $a.male_blue_2 14 41;At $img $a.house 54 42;At $img $a.cow 93 41
    }else{
        foreach($v in @(@('house',24,44),@('hearth_0',60,44),@('cow',85,23),@('pig',84,44),@('hen',102,44))){
            $sprite=$a[$v[0]]
            if($on){
                $border=Canvas ($sprite.Width+2) ($sprite.Height+2)
                for($y=0;$y -lt $sprite.Height;$y++){for($x=0;$x -lt $sprite.Width;$x++){
                    if($sprite.GetPixel($x,$y).A){
                        foreach($d in @(@(0,1),@(1,0),@(2,1),@(1,2))){$border.SetPixel(($x+$d[0]),($y+$d[1]),(Ink '#4e4140'))}
                    }
                }}
                At $img $border $v[1] ($v[2]+1);$border.Dispose()
            }
            At $img $sprite $v[1] $v[2]
        }
    }
    $img
}
function Conditions($a,$style){
    $w=448;$rh=325;$sheet=Canvas (6*$w+32) (4*$rh+64) '#292726'
    Label $sheet 16 8 "$style  /  조건 비교     ·     위 4배    아래 1배" 23
    $rows=@('파란 상의','빨간 상의','접지 그림자','건물·가축 외곽선')
    for($r=0;$r -lt 4;$r++){for($b=0;$b -lt 3;$b++){foreach($on in 0,1){
        $x=8+(2*$b+$on)*$w+8*$b;$y=54+$r*$rh
        $flag=if($r -lt 2){"$(2+$on)톤"}else{@('없음','있음')[$on]}
        Label $sheet ($x+6) $y "$($rows[$r])   /   $flag   ·   $($backs[$b])"
        $sample=Sample $a $r $on $backs[$b]
        Blit $sheet $sample $x ($y+27) 4
        Rect $sheet $x ($y+242) $w 65 $backs[$b]
        Blit $sheet $sample ($x+168) ($y+248);$sample.Dispose()
    }}}
    Save $sheet "conditions_${style}_4x";$sheet.Dispose()
}
$compare=Canvas (3*4*$sw) (4*$sh+48) '#292726'
$old=Legacy $backs[0];Blit $compare $old 0 48 4;$old.Dispose()
Label $compare 15 8 '현재   /   임시 도형과 기존 주민' 21
foreach($style in 'A','B'){
    $assets=Make-Assets $style
    if ($style -eq 'B') { Save-BabyAssets $assets }
    $sceneStrip=Canvas (3*$sw) $sh
    foreach($b in 0..2){
        $scene=Scene $assets $backs[$b];Blit $sceneStrip $scene ($b*$sw) 0
        if($b -eq 0){
            $col=if($style -eq 'A'){1}else{2}
            Blit $compare $scene ($col*$sw*4) 48 4
            $caption=if($style -eq 'A'){'A   /   명암 강화'}else{'B   /   질감과 소재'}
            Label $compare ($col*$sw*4+15) 8 $caption 21
        }
        $scene.Dispose()
    }
    Save $sceneStrip "preview_scene_${style}_1x"
    $big=Canvas ($sceneStrip.Width*4) ($sh*4);Blit $big $sceneStrip 0 0 4
    Save $big "preview_scene_${style}_4x";$big.Dispose();$sceneStrip.Dispose()
    Conditions $assets $style
    foreach($img in $assets.Values){$img.Dispose()}
}
Save $compare compare_4x;$compare.Dispose()
Write-Output 'Generated A and B assets, scenes, condition sheets and baseline comparison.'

