# Run with PowerShell. A character in the grid represents one native pixel.
param([switch]$AnimationOnly, [switch]$GesturesOnly, [switch]$BuildOnly)
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Drawing

$heads = [ordered]@{
    male = @(
        '................'
        '.....HHHHHH.....'
        '....HGGHHHHH....'
        '...HGHHHHHHHH...'
        '..HHHHSSSSHHHH..'
        '..HHSSSSSSSSHH..'
        '..HSSHSSSSHSSH..'
        '..SSSHSSSSHSSS..'
        '..SBBSSSSSSBBS..'
        '...SSSSMMSSSS...'
        '....SSSSSSSS....'
        '......SSSS......'
        '....TTDSSDTT....'
        '...TTTTDDTTTT...'
    )
    female = @(
        '................'
        '.....HHHHHH.....'
        '....HGGHHHHH....'
        '...HGHHHHHHHH...'
        '..HHHSSSSHHHHH..'
        '..HHSSSSSSSHHH..'
        '..HHSHSSSSHSHH..'
        '..HHSHSSSSHSHH..'
        '..HHBBSSSSBBHH..'
        '..HHSSSMMSSSHH..'
        '..HHHSSSSSSHHH..'
        '..HHH.SSSS.HHH..'
        '..HHTTDSSDTTHH..'
        '..HHTTTDDTTTHH..'
    )
}

$body = @{
    male = @(
        # arms = cols 3-4 / 11-12, seam at 5 / 10, cuffs one row above the hands
        '...TTDTTTTDTT...'
        '...TTDTTTTDTT...'
        '...DDTTTTTTDD...'
        '...SSTTTTTTSS...'
        '....LLLLLLLL....'
        '....PPPQQPPP....'
        '....PPQ..QPP....'
        '....PPQ..QPP....'
        '....PPQ..QPP....'
    )
    female = @(
        # arms match the male (hands on row 17); belt narrowed to cols 5-10 so the arms pass beside it
        '...TTDTTTTDTT...'
        '...TTDTTTTDTT...'
        '...DDLLLLLLDD...'
        '...SSKKKKKKSS...'
        '....KKKKKKKK....'
        # pleats at cols 5 / 10 line up with the shirt seams; no edge shadow (read as bumps)
        '...KKKKKKKKKK...'
        '...KKAKKKKAKK...'
        '....SSS..SSS....'
        '....SSS..SSS....'
    )
}

$palette = @{
    H = '#1e1e1e'
    G = '#4a4a4a'
    S = '#fbceb1'
    B = '#f4a0a0'
    M = '#c97a6a'
    L = '#3a2a22'
    P = '#e6d3b3'
    Q = '#c4ae8a'
    K = '#6b5444'
    A = '#4e3c30'
    F = '#2e2420'
}
$outfits = [ordered]@{
    timid_blue = @('#4a7bd0', '#2f4f8f')
    active_green = @('#5aa05a', '#3a6e3a')
    hot_red = @('#d04848', '#8e2e2e')
    easy_yellow = @('#e8c840', '#b0902a')
    kind_pink = @('#f0a0c8', '#c070a0')
    diligent_orange = @('#e8883a', '#a8561e')
}

function Save-Piskel($name, $pngPath) {
    $png = [Convert]::ToBase64String([IO.File]::ReadAllBytes($pngPath))
    $layer = @{
        name = 'Resident'
        opacity = 1
        frameCount = 1
        chunks = @(@{ layout = @(,@(0)); base64PNG = "data:image/png;base64,$png" })
    } | ConvertTo-Json -Depth 8 -Compress
    $project = @{
        modelVersion = 2
        piskel = @{
            name = $name
            description = 'hot_red'
            fps = 1
            width = 16
            height = 24
            layers = @($layer)
            hiddenFrames = @()
        }
    } | ConvertTo-Json -Depth 8
    [IO.File]::WriteAllText((Join-Path $PSScriptRoot "$name.piskel"), $project)
}

function New-FrameStrip($sprite, $count) {
    $strip = [Drawing.Bitmap]::new((16 * $count), 24)
    $canvas = [Drawing.Graphics]::FromImage($strip)
    for ($i = 0; $i -lt $count; $i++) {
        $canvas.DrawImageUnscaled($sprite, (16 * $i), 0)
    }
    $canvas.Dispose()
    return $strip
}

function Save-Animations($sprite, $name, $previewCanvas, $previewRow) {
    $skin = [Drawing.ColorTranslator]::FromHtml($palette.S)
    $eye = [Drawing.ColorTranslator]::FromHtml($palette.H)
    $shoe = [Drawing.ColorTranslator]::FromHtml($palette.F)
    $idle = New-FrameStrip $sprite 4
    foreach ($x in 5, 10) {
        $idle.SetPixel((16 + $x), 6, $skin)
        foreach ($y in 6, 7) {
            $idle.SetPixel((32 + $x), $y, $skin)
            $idle.SetPixel((32 + $x - 1), $y, $eye)
            $idle.SetPixel((48 + $x), $y, $skin)
            $idle.SetPixel((48 + $x + 1), $y, $eye)
        }
    }
    $walk = New-FrameStrip $sprite 2
    foreach ($start in 3, (16 + 9)) {
        for ($x = $start; $x -lt $start + 4; $x++) {
            $walk.SetPixel($x, 22, $shoe)
            $walk.SetPixel($x, 23, [Drawing.Color]::FromArgb(0, 0, 0, 0))
        }
    }
    $idle.Save((Join-Path $PSScriptRoot "${name}_idle.png"), [Drawing.Imaging.ImageFormat]::Png)
    $walk.Save((Join-Path $PSScriptRoot "${name}_walk.png"), [Drawing.Imaging.ImageFormat]::Png)
    $previewCanvas.DrawImageUnscaled($idle, 0, (24 * $previewRow))
    $previewCanvas.DrawImageUnscaled($walk, 64, (24 * $previewRow))
    $idle.Dispose()
    $walk.Dispose()
}

function Save-Preview($source, $filename) {
    $preview = [Drawing.Bitmap]::new(($source.Width * 10), ($source.Height * 10))
    $graphics = [Drawing.Graphics]::FromImage($preview)
    $graphics.Clear([Drawing.ColorTranslator]::FromHtml('#2d6f8a'))
    $graphics.InterpolationMode = [Drawing.Drawing2D.InterpolationMode]::NearestNeighbor
    $graphics.PixelOffsetMode = [Drawing.Drawing2D.PixelOffsetMode]::Half
    $graphics.DrawImage($source, [Drawing.Rectangle]::new(0, 0, $preview.Width, $preview.Height), 0, 0, $source.Width, $source.Height, [Drawing.GraphicsUnit]::Pixel)
    $graphics.Dispose()
    $preview.Save((Join-Path $PSScriptRoot $filename), [Drawing.Imaging.ImageFormat]::Png)
    $preview.Dispose()
}

# Stamp opaque pixels over the current pose. A dot preserves the layer below.
function Add-Pixels($bitmap, $x, $y, [string[]]$rows) {
    for ($dy = 0; $dy -lt $rows.Count; $dy++) {
        for ($dx = 0; $dx -lt $rows[$dy].Length; $dx++) {
            $key = [string]$rows[$dy][$dx]
            if ($key -ne '.') { $bitmap.SetPixel(($x + $dx), ($y + $dy), $ink[$key]) }
        }
    }
}

function Clear-Pixels($bitmap, $x, $y, $width, $height) {
    for ($dy = 0; $dy -lt $height; $dy++) {
        for ($dx = 0; $dx -lt $width; $dx++) {
            $bitmap.SetPixel(($x + $dx), ($y + $dy), $clear)
        }
    }
}

# Arm coordinates describe the hand, with a two-pixel sleeve from the shoulder.
function Set-Arm($frame, $side, $handX, $handY, $shoulderY = 14) {
    $sx = if ($side -eq 'left') { 3 } else { 11 }
    Clear-Pixels $frame $sx $shoulderY 2 ([Math]::Min(4, 24 - $shoulderY))
    $dx = $handX - $sx
    $dy = $handY - $shoulderY
    $steps = [Math]::Max(1, [Math]::Max([Math]::Abs($dx), [Math]::Abs($dy)))
    for ($n = 0; $n -lt $steps; $n++) {
        $x = $sx + [int][Math]::Round($dx * $n / $steps)
        $y = $shoulderY + [int][Math]::Round($dy * $n / $steps)
        $sleeve = if ($n -eq $steps - 1) { 'DD' } else { 'TT' }
        Add-Pixels $frame $x $y $sleeve
    }
    Add-Pixels $frame $handX $handY 'SS'
}

function Copy-WalkLegs($frame, $walk, $step) {
    for ($y = 19; $y -lt 24; $y++) {
        for ($x = 0; $x -lt 16; $x++) {
            $frame.SetPixel($x, $y, $walk.GetPixel((16 * $step + $x), $y))
        }
    }
}

# Lower the head and torso as one layer, retaining the planted shoes.
function Lower-Body($frame, $idle, $offset) {
    for ($y = 0; $y -lt 23; $y++) {
        for ($x = 0; $x -lt 16; $x++) {
            $color = if ($y -lt $offset) { $clear } else { $idle.GetPixel($x, ($y - $offset)) }
            $frame.SetPixel($x, $y, $color)
        }
    }
}

function Set-Gesture($frame, $tag, $i, $idle, $walk, $gender) {
    switch ($tag) {
        'talk' {
            if ($i -in 1, 2) { Add-Pixels $frame 7 10 'MM' }
            if ($i -ge 2) { Set-Arm $frame right 12 @(17,17,15,16)[$i] }
        }
        'build' {
            Set-Arm $frame right 13 @(17,15,13,17)[$i]
            switch ($i) {
                0 { Add-Pixels $frame 13 18 @('.W','.W','.W','YYY','YYY') }
                1 { Add-Pixels $frame 13 10 @('YYY','YYY','..W','.W','.W') }
                2 { Add-Pixels $frame 13 6 @('YYY','YYY','.W','.W','.W','.W','.W') }
                3 { Add-Pixels $frame 13 18 @('.W','.W','.W','.W','YYY','YYY') }
            }
            # The outermost face and hair pixels extend into column 13.
            for ($y = 6; $y -le 13; $y++) {
                $edge = $idle.GetPixel(13, $y)
                if ($edge.A) { $frame.SetPixel(13, $y, $edge) }
            }
        }
        'feed' {
            if ($i -gt 0) { Set-Arm $frame right @(11,12,13,12)[$i] @(17,16,16,16)[$i] }
            if ($i -eq 2) {
                Add-Pixels $frame 13 16 'SSS'
                Add-Pixels $frame 12 19 @('..N','N..','...N')
            }
        }
        'carry' {
            if ($i -in 1, 3) { Copy-WalkLegs $frame $walk ([int]($i -eq 3)) }
            Set-Arm $frame left 5 15
            Set-Arm $frame right 9 15
            Add-Pixels $frame 5 12 @('....OO','.RRRO.','RRRRR.','.RRR..')
        }
        'childcare' {
            $shift = @(0,-1,0,1)[$i]
            Set-Arm $frame left (5 + $shift) 16
            Set-Arm $frame right (9 + $shift) 16
            Add-Pixels $frame (5 + $shift) 12 @('.SS..','SSSCC','.CCCC','..CCC')
        }
        'lifted' {
            foreach ($x in 5, 9) { Add-Pixels $frame $x 6 @('HH','HH') }
            $wave = $i % 2
            Set-Arm $frame left 1 (7 + $wave)
            Set-Arm $frame right 13 (8 - $wave)
            if ($i -in 0, 2) { Copy-WalkLegs $frame $walk ([int]($i -eq 2)) }
        }
        'dropped' {
            if ($i -lt 2) {
                $offset = @(3,1)[$i]
                Lower-Body $frame $idle $offset
                Set-Arm $frame left @(0,2)[$i] @(18,17)[$i] (14 + $offset)
                Set-Arm $frame right @(14,12)[$i] @(18,17)[$i] (14 + $offset)
            }
        }
        'rub_head' {
            foreach ($x in 5, 10) {
                Add-Pixels $frame $x 6 'S'
                Add-Pixels $frame ($x - [int]($x -eq 10)) 7 'HH'
            }
            Set-Arm $frame right 13 @(8,6,5,6)[$i]
        }
        'kick' {
            if ($i -eq 1) { Copy-WalkLegs $frame $walk 1 }
            if ($i -ge 2) {
                Clear-Pixels $frame 9 21 7 3
                $leg = if ($gender -eq 'male') { 'QPP' } else { 'SSS' }
                if ($i -eq 2) {
                    Add-Pixels $frame 10 21 ($leg + 'FFF')
                    Add-Pixels $frame 11 22 ($leg + 'FF')
                } else {
                    Add-Pixels $frame 10 21 $leg
                    Add-Pixels $frame 11 22 $leg
                    Add-Pixels $frame 11 23 'FFFF'
                }
            }
        }
        'sit' {
            if ($i -gt 0) { Lower-Body $frame $idle (2 * $i) }
            if ($i -eq 2) {
                $leg = if ($gender -eq 'male') { 'PPQ' } else { 'SSS' }
                Add-Pixels $frame 3 21 $leg
                Add-Pixels $frame 10 21 $leg
                Add-Pixels $frame 2 22 $leg
                Add-Pixels $frame 11 22 $leg
                Clear-Pixels $frame 0 23 16 1
                Add-Pixels $frame 1 23 'FFFF......FFFF'
            }
        }
        'pat' {
            Set-Arm $frame right @(12,14,14,14)[$i] @(16,15,16,15)[$i]
        }
        'dust_off' {
            if ($i -gt 0) {
                Set-Arm $frame left @(3,5,4,5)[$i] 18
                Set-Arm $frame right @(11,9,10,9)[$i] 18
            }
        }
    }
}

function Save-Gestures {
    $actions = [ordered]@{
        talk=4; build=4; feed=4; carry=4; childcare=4; lifted=4
        dropped=3; rub_head=4; kick=4; sit=3; pat=4; dust_off=4
    }
    $icons = [ordered]@{
        heart_big = @('.EE...EE.','EUUE.EEEE','EUEEEEEEE','EEEEEEEEE','.EEEEEEE.','..EEEEE..','...EEE...','....E....')
        heart_small = @('.E.E.','EUEEE','EEEEE','.EEE.','..E..')
        heart_broken = @('.EE...EE.','EUUE.EEEE','EUEE.EEEE','EEE.EEEEE','.EEE.EEE.','..EE.EE..','...E.E...','....E....')
        anger = @('.E.E.','EE.EE','.....','EE.EE','.E.E.')
    }
    $ink = @{}
    $props = @{ W='#8a5a3a'; Y='#6a6a6a'; R='#c0504a'; O='#f0e6d0'; N='#e0c060'; C='#f0ece0'; E='#e04060'; U='#ff90a8' }
    foreach ($entry in ($palette + $props).GetEnumerator()) {
        $ink[$entry.Key] = [Drawing.ColorTranslator]::FromHtml($entry.Value)
    }
    $clear = [Drawing.Color]::FromArgb(0,0,0,0)
    $previewSheet = [Drawing.Bitmap]::new(128, (24 * $actions.Count + 12))
    $previewCanvas = [Drawing.Graphics]::FromImage($previewSheet)
    foreach ($gender in $heads.Keys) {
        foreach ($outfit in $outfits.Keys) {
            $prefix = Join-Path $PSScriptRoot "resident_${gender}_${outfit}"
            $ink.T = [Drawing.ColorTranslator]::FromHtml($outfits[$outfit][0])
            $ink.D = [Drawing.ColorTranslator]::FromHtml($outfits[$outfit][1])
            $idle = [Drawing.Bitmap]::new("${prefix}_idle.png")
            $walk = [Drawing.Bitmap]::new("${prefix}_walk.png")
            $row = 0
            foreach ($action in $actions.GetEnumerator()) {
                $strip = [Drawing.Bitmap]::new((16 * $action.Value), 24)
                $canvas = [Drawing.Graphics]::FromImage($strip)
                for ($i = 0; $i -lt $action.Value; $i++) {
                    $frame = $idle.Clone([Drawing.Rectangle]::new(0,0,16,24), [Drawing.Imaging.PixelFormat]::Format32bppArgb)
                    Set-Gesture $frame $action.Key $i $idle $walk $gender
                    $canvas.DrawImageUnscaled($frame, (16 * $i), 0)
                    $frame.Dispose()
                }
                $canvas.Dispose()
                if (-not $BuildOnly -or $action.Key -eq 'build') {
                    $strip.Save(("${prefix}_" + $action.Key + '.png'), [Drawing.Imaging.ImageFormat]::Png)
                }
                if ($gender -eq 'male' -and $outfit -eq 'timid_blue') { $previewCanvas.DrawImageUnscaled($strip, 0, (24 * $row)) }
                if ($gender -eq 'female' -and $outfit -eq 'kind_pink') { $previewCanvas.DrawImageUnscaled($strip, 64, (24 * $row)) }
                $strip.Dispose()
                $row++
            }
            $walk.Dispose()
            $idle.Dispose()
        }
    }
    $column = 0
    foreach ($icon in $icons.GetEnumerator()) {
        $bitmap = [Drawing.Bitmap]::new($icon.Value[0].Length, $icon.Value.Count)
        Add-Pixels $bitmap 0 0 $icon.Value
        if (-not $BuildOnly) {
            $bitmap.Save((Join-Path $PSScriptRoot ('icon_' + $icon.Key + '.png')), [Drawing.Imaging.ImageFormat]::Png)
        }
        $previewCanvas.DrawImageUnscaled($bitmap, (12 + 32 * $column), (24 * $actions.Count + 2))
        $bitmap.Dispose()
        $column++
    }
    $previewCanvas.Dispose()
    Save-Preview $previewSheet 'preview_gestures_10x.png'
    $previewSheet.Dispose()
}

if ($GesturesOnly -or $BuildOnly) {
    Save-Gestures
    return
}

$animSheet = [Drawing.Bitmap]::new(96, (24 * $heads.Count * $outfits.Count))
$animCanvas = [Drawing.Graphics]::FromImage($animSheet)
$sheet = [Drawing.Bitmap]::new(96, 48)
$row = 0
foreach ($gender in $heads.Keys) {
    $grid = $heads[$gender] + $body[$gender] + '...FFFF..FFFF...'
    if ($grid.Count -ne 24 -or ($grid | Where-Object { $_.Length -ne 16 })) {
        throw "Invalid pixel grid for $gender"
    }
    $column = 0
    foreach ($key in $outfits.Keys) {
        $palette.T, $palette.D = $outfits[$key]
        $sprite = [Drawing.Bitmap]::new(16, 24)
        for ($y = 0; $y -lt 24; $y++) {
            for ($x = 0; $x -lt 16; $x++) {
                $symbol = [string]$grid[$y][$x]
                if ($symbol -eq '.') { continue }
                $color = [Drawing.ColorTranslator]::FromHtml($palette[$symbol])
                $sprite.SetPixel($x, $y, $color)
            }
        }
        if ($gender -eq 'female') {
            $bow = @('.T.T.', 'TTDTT', '.D.D.')
            for ($y = 0; $y -lt $bow.Count; $y++) {
                for ($x = 0; $x -lt $bow[$y].Length; $x++) {
                    $symbol = [string]$bow[$y][$x]
                    if ($symbol -ne '.') {
                        $sprite.SetPixel((8 + $x), (3 + $y), [Drawing.ColorTranslator]::FromHtml($palette[$symbol]))
                    }
                }
            }
        }
        $pngPath = Join-Path $PSScriptRoot "resident_${gender}_$key.png"
        Save-Animations $sprite "resident_${gender}_$key" $animCanvas ($row * $outfits.Count + $column)
        if (!$AnimationOnly) {
            $sprite.Save($pngPath, [Drawing.Imaging.ImageFormat]::Png)
            if ($key -eq 'hot_red') { Save-Piskel "resident_$gender" $pngPath }
        }
        for ($y = 0; $y -lt 24; $y++) {
            for ($x = 0; $x -lt 16; $x++) {
                $sheet.SetPixel(($column * 16 + $x), ($row * 24 + $y), $sprite.GetPixel($x, $y))
            }
        }
        $sprite.Dispose()
        $column++
    }
    $row++
}
if (!$AnimationOnly) {
    $sheet.Save((Join-Path $PSScriptRoot 'sheet_1x.png'), [Drawing.Imaging.ImageFormat]::Png)
    Save-Preview $sheet 'preview_10x.png'
}
$sheet.Dispose()
$animCanvas.Dispose()
Save-Preview $animSheet 'preview_anim_10x.png'
$animSheet.Dispose()
