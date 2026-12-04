# Run with PowerShell. A character in the grid represents one native pixel.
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
        $sprite.Save($pngPath, [Drawing.Imaging.ImageFormat]::Png)
        if ($key -eq 'hot_red') { Save-Piskel "resident_$gender" $pngPath }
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
$sheet.Save((Join-Path $PSScriptRoot 'sheet_1x.png'), [Drawing.Imaging.ImageFormat]::Png)
$preview = [Drawing.Bitmap]::new(960, 480)
$graphics = [Drawing.Graphics]::FromImage($preview)
$graphics.Clear([Drawing.ColorTranslator]::FromHtml('#2d6f8a'))
$graphics.InterpolationMode = [Drawing.Drawing2D.InterpolationMode]::NearestNeighbor
$graphics.PixelOffsetMode = [Drawing.Drawing2D.PixelOffsetMode]::Half
$graphics.DrawImage($sheet, [Drawing.Rectangle]::new(0, 0, 960, 480), 0, 0, 96, 48, [Drawing.GraphicsUnit]::Pixel)
$graphics.Dispose()
$preview.Save((Join-Path $PSScriptRoot 'preview_10x.png'), [Drawing.Imaging.ImageFormat]::Png)
$preview.Dispose()
$sheet.Dispose()
