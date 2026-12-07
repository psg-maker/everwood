# Coordinates use the front elevation. Each step into depth moves (+1,-2).
function Set-V4Block($x,$y,$w,$h,$color) {
    for ($j=$y; $j -lt $y+$h; $j++) {
        for ($i=$x; $i -lt $x+$w; $i++) { $building.SetPixel($i,$j,$inks[$color]) }
    }
}

function Add-V4Box($x,$y,$w,$h,$depth,$front,$top,$side) {
    # y is the upper edge of the visible front wall.
    for ($i=$depth; $i -gt 0; $i--) {
        Set-V4Block ($x+$i) ($y-2*$i) $w $h ink
        Set-V4Block ($x+$i+1) ($y-2*$i+1) ($w-2) 2 $top
        Set-V4Block ($x+$w+$i-2) ($y-2*$i+2) 1 ($h-2) $side
    }
    Set-V4Block $x $y $w $h ink
    if ($w -gt 2 -and $h -gt 2) { Set-V4Block ($x+1) ($y+1) ($w-2) ($h-2) $front }
    # Join the parallel roof edges and draw the shaded right face.
    for ($i=1; $i -le $depth; $i++) {
        Set-V4Block ($x+$i+1) ($y-2*$i+1) ($w-2) 1 $top
        if ($i -lt $depth) {
            Set-V4Block ($x+$i+1) ($y-2*$i) ($w-2) 1 $top
            Set-V4Block ($x+$w-1+$i) ($y-2*$i+1) 1 ($h-2) $side
        }
    }
}
function Add-V4Window($x,$y) {
    Set-V4Block $x $y 5 6 bark
    Set-V4Block ($x+1) ($y+1) 3 3 glass
    Set-V4Block ($x+1) ($y+1) 1 2 glint
    Set-V4Block $x ($y+5) 5 1 honey
}
function New-V4Hall {
    Add-V4Box 3 31 43 13 3 plaster cream timber
    Set-V4Block 4 41 40 2 stone
    foreach ($x in 6,16,32,42) { Set-V4Block $x 32 2 9 timber }
    Add-V4Window 9 34
    Add-V4Window 35 34
    Set-V4Block 21 33 8 11 ink
    Set-V4Block 22 34 6 9 bark
    Set-V4Block 25 35 1 8 timber
    Set-V4Block 23 38 1 1 honey
    Add-V4Box 18 44 14 3 1 stone pale slate
    Set-V4Block 18 44 14 1 pale
    Add-V4Box 1 29 47 4 4 bark slate timber
    foreach ($j in 0..2) {
        $y=23+2*$j
        for ($x=7+($j%2)*2; $x -lt 46; $x+=6) {
            Set-V4Block $x $y 2 1 stone
        }
    }
    Add-V4Box 20 14 10 14 2 plaster cream timber
    Set-V4Block 21 24 8 2 timber
    Set-V4Block 22 16 5 5 bark
    Set-V4Block 23 17 3 3 cream
    Set-V4Block 24 17 1 2 ink
    Set-V4Block 25 18 1 1 ink
    # Stepped slate cap with copper finial.
    for ($r=0; $r -le 5; $r++) {
        Set-V4Block (25-$r) (6+$r) (2*$r+2) 1 ink
        if ($r -gt 0) { Set-V4Block (26-$r) (6+$r) $r 1 slate }
    }
    Set-V4Block 19 12 14 2 bark
    Set-V4Block 25 3 1 3 honey
}
function New-V4Dwelling {
    Add-V4Box 2 18 29 14 4 plaster cream timber
    Set-V4Block 3 29 27 2 stone
    Set-V4Block 4 20 2 9 timber
    Set-V4Block 27 20 2 9 timber
    Add-V4Window 9 22
    Set-V4Block 19 22 6 9 bark
    Set-V4Block 20 23 3 7 wood
    Set-V4Block 22 26 1 1 honey
    # The thatched gable is extruded above its front triangle.
    for ($r=0; $r -le 11; $r++) {
        $span=[int][Math]::Floor(15*$r/11)
        for ($d=4; $d -ge 0; $d--) {
            $x=16-$span+$d
            $y=10+$r-2*$d
            Set-V4Block $x $y (2*$span+1) 1 ink
            if ($span -gt 0) {
                $mat=if ($d -eq 0) {'straw'} else {'honey'}
                Set-V4Block ($x+1) $y (2*$span-1) 1 $mat
            }
        }
    }
    foreach ($r in 3,6,9) {
        for ($x=17-$r; $x -lt 16+$r; $x+=4) { Set-V4Block $x (10+$r) 1 2 'thatch' }
    }
    Set-V4Block 1 21 31 1 bark
    Set-V4Block 19 31 6 1 pale
}
function New-V4Workshop {
    # Tall slatted curing vent alongside a broad open work bay.
    Add-V4Box 3 12 9 21 2 wood honey bark
    foreach ($y in 14,17,20) { Set-V4Block 5 $y 5 1 ink }
    Add-V4Box 2 10 11 4 2 bark slate timber
    Add-V4Box 12 22 20 11 3 bark timber wood
    Set-V4Block 13 23 16 7 ink
    Set-V4Block 16 24 12 4 bark
    Set-V4Block 13 21 2 11 honey
    Set-V4Block 29 21 2 11 wood
    Set-V4Block 15 28 13 2 cream
    Set-V4Block 16 30 2 2 wood
    Set-V4Block 25 30 2 2 wood
    Add-V4Box 11 20 22 4 4 wood straw timber
    foreach ($x in 15,21,27) {
        for ($i=0; $i -lt 7; $i++) {
            Set-V4Block ($x+[int][Math]::Floor($i/2)) (20-$i) 2 1 cream
        }
        Set-V4Block $x 21 2 2 cream
    }
    Add-V4Box 0 31 7 5 1 wood honey bark
    Set-V4Block 1 33 5 1 slate
}
function New-V4Site {
    Add-V4Box 2 18 30 4 5 stone pale slate
    # Timber sill around exposed packed earth, with low masonry at the back.
    for ($d=0; $d -lt 9; $d++) {
        $sx=4+[int][Math]::Floor($d/2)
        Set-V4Block $sx (18-$d) 26 1 wood
        if ($d -in 0,8) { Set-V4Block $sx (18-$d) 26 1 honey }
    }
    foreach ($x in 9,16,23) { Add-V4Box $x 9 7 4 1 stone pale slate }
    foreach ($pair in @(@(3,13),@(31,13),@(35,5))) {
        Add-V4Box $pair[0] $pair[1] 3 7 1 timber honey bark
    }
    Set-V4Block 11 15 10 2 bark
    Set-V4Block 11 15 9 1 honey
    Set-V4Block 13 13 10 1 straw
}
function New-V4Hearth($phase) {
    Add-V4Box 2 16 20 5 4 slate stone bark
    for ($d=0; $d -lt 5; $d++) {
        Set-V4Block (5+[int][Math]::Floor($d/2)) (15-$d) 14 1 ink
    }
    foreach ($x in 3,8,13,18) {
        Set-V4Block $x 17 3 2 stone
        Set-V4Block $x 16 3 1 pale
    }
    Set-V4Block 8 14 10 2 timber
    $flames=@(
        @('....r..','....rr.','.r.rrr.','.rrrrrr','rryyrrr','.ryyyr.'),
        @('..r....','..rr.r.','.rrr.rr','.rrrrrr','rryyyrr','.ryyyr.'),
        @('.....r.','....rr.','..r.rr.','.rrrrrr','rryyyrr','.ryyyr.')
    )
    $rows=$flames[$phase]
    for ($j=0;$j -lt $rows.Count;$j++) {
        for ($i=0;$i -lt $rows[$j].Length;$i++) {
            $c=$rows[$j][$i]
            if ($c -eq '.') { continue }
            $name=if ($c -eq 'r') {'ember'} else {'flame'}
            Set-V4Block (10+$i) (8+$j) 1 1 $name
        }
    }
}
function Write-Buildings($directory) {
    $inks=@{
        ink='3e3537'; bark='5a4340'; timber='775746'; wood='a5754c'
        plaster='dbb888'; cream='ffe0a0'; straw='edc781'; honey='c79658'
        thatch='b4844d'; slate='61696c'; stone='999e96'; pale='bec0b5'
        glass='79a19c'; glint='a7c8c0'; ember='d77a42'; flame='ffcd72'
    }
    foreach ($key in @($inks.Keys)) { $inks[$key]=[Drawing.ColorTranslator]::FromHtml('#'+$inks[$key]) }
    foreach ($name in 'hut','house','butchery','site','hearth_0','hearth_1','hearth_2') {
        $width,$height=switch -Wildcard ($name) {
            hut {54;48} house {38;34} butchery {38;37} site {39;23} 'hearth_*' {28;23}
        }
        $building=[Drawing.Bitmap]::new($width,$height)
        try {
            switch -Wildcard ($name) {
                hut {New-V4Hall} house {New-V4Dwelling} butchery {New-V4Workshop}
                site {New-V4Site} 'hearth_*' {New-V4Hearth ([int]$name.Substring(7))}
            }
            $building.Save((Join-Path $directory "$name.png"),[Drawing.Imaging.ImageFormat]::Png)
        } finally { $building.Dispose() }
    }
}
