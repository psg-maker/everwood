# Run from any directory. Stage 1 supplies the approved pen_P1.png.
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Drawing
. (Join-Path $PSScriptRoot 'buildings_v4.ps1')
. (Join-Path $PSScriptRoot 'animals_v4.ps1')
Write-Buildings $PSScriptRoot
Write-Livestock $PSScriptRoot

function Save-V4Bitmap($Bitmap, $Name) {
    $Bitmap.Save((Join-Path $PSScriptRoot $Name), [Drawing.Imaging.ImageFormat]::Png)
}

function Export-V4Preview($Bitmap, $Name) {
    Save-V4Bitmap $Bitmap ("${Name}_1x.png")
    $large = [Drawing.Bitmap]::new($Bitmap.Width * 4, $Bitmap.Height * 4)
    $graphics = [Drawing.Graphics]::FromImage($large)
    try {
        $graphics.InterpolationMode = [Drawing.Drawing2D.InterpolationMode]::NearestNeighbor
        $graphics.PixelOffsetMode = [Drawing.Drawing2D.PixelOffsetMode]::Half
        $bounds = [Drawing.Rectangle]::new(0, 0, $large.Width, $large.Height)
        $graphics.DrawImage($Bitmap, $bounds, 0, 0, $Bitmap.Width, $Bitmap.Height, [Drawing.GraphicsUnit]::Pixel)
        Save-V4Bitmap $large ("${Name}_4x.png")
    } finally {
        $graphics.Dispose()
        $large.Dispose()
    }
}

$original = [Drawing.Bitmap]::new((Join-Path $PSScriptRoot 'pen_P1.png'))
try {
    foreach ($layer in 'back','front') {
        $part = [Drawing.Bitmap]::new(88,88)
        try {
            $top = if ($layer -eq 'back') { 0 } else { 44 }
            for ($y = $top; $y -lt $top + 44; $y++) {
                for ($x = 0; $x -lt 88; $x++) {
                    $part.SetPixel($x,$y,$original.GetPixel($x,$y))
                }
            }
            Save-V4Bitmap $part "pen_${layer}.png"
        } finally { $part.Dispose() }
    }
} finally { $original.Dispose() }

$assets = @{}
function Paint-V4Frame($Graphics, $Key, $Frame, $CenterX, $Baseline) {
    $sheet = $assets["livestock_$Key"]
    $width = [int]($sheet.Width / 6)
    $target = [Drawing.Rectangle]::new($CenterX - [int]($width / 2), $Baseline - $sheet.Height, $width, $sheet.Height)
    $Graphics.DrawImage($sheet, $target, $Frame * $width, 0, $width, $sheet.Height, [Drawing.GraphicsUnit]::Pixel)
}

function Paint-V4Building($Graphics, $Key, $CenterX, $CenterY) {
    $sprite = $assets[$Key]
    $Graphics.DrawImageUnscaled($sprite, [int]($CenterX - $sprite.Width / 2), [int]($CenterY - $sprite.Height / 2))
}

function Paint-V4Pen($Graphics, $CenterX, $CenterY) {
    Paint-V4Building $Graphics 'pen_back' $CenterX $CenterY
    Paint-V4Frame $Graphics 'cow' 0 ($CenterX - 8) ($CenterY + 6)
    Paint-V4Frame $Graphics 'pig' 3 ($CenterX + 14) ($CenterY - 10)
    Paint-V4Frame $Graphics 'cow' 1 ($CenterX - 12) ($CenterY + 36)
    Paint-V4Building $Graphics 'pen_front' $CenterX $CenterY
}

try {
    foreach ($key in 'livestock_cow','livestock_pig','livestock_chicken','pen_front','pen_back','butchery','hut','house','hearth_0','hearth_1','hearth_2','site') {
        $assets[$key] = [Drawing.Bitmap]::new((Join-Path $PSScriptRoot "$key.png"))
    }
    $colors = '#d8d8d8','#1f2a3a','#4a6a3a'
    foreach ($kind in 'livestock','buildings') {
        $width = if ($kind -eq 'livestock') { 352 } else { 288 }
        $rowHeight = if ($kind -eq 'livestock') { 100 } else { 192 }
        $preview = [Drawing.Bitmap]::new($width, $rowHeight * 3)
        $g = [Drawing.Graphics]::FromImage($preview)
        try {
            for ($row = 0; $row -lt 3; $row++) {
                $top = $row * $rowHeight
                $brush = [Drawing.SolidBrush]::new([Drawing.ColorTranslator]::FromHtml($colors[$row]))
                try { $g.FillRectangle($brush, 0, $top, $width, $rowHeight) }
                finally { $brush.Dispose() }
                if ($kind -eq 'livestock') {
                    $species = 'cow','pig','chicken'
                    for ($index = 0; $index -lt $species.Length; $index++) {
                        for ($frame = 0; $frame -lt 6; $frame++) {
                            Paint-V4Frame $g $species[$index] $frame (18 + 30 * $frame) ($top + 26 + 28 * $index)
                        }
                    }
                    Paint-V4Pen $g 242 ($top + 50)
                    Paint-V4Building $g 'butchery' 320 ($top + 50)
                } else {
                    # Neighboring centers follow the 96-pixel village grid.
                    Paint-V4Building $g 'hut' 48 ($top + 48)
                    Paint-V4Building $g 'house' 144 ($top + 48)
                    Paint-V4Building $g 'site' 240 ($top + 48)
                    Paint-V4Building $g "hearth_$row" 48 ($top + 144)
                    Paint-V4Building $g 'butchery' 144 ($top + 144)
                    Paint-V4Pen $g 240 ($top + 144)
                }
            }
            Export-V4Preview $preview "preview_$kind"
        } finally {
            $g.Dispose()
            $preview.Dispose()
        }
    }
} finally {
    foreach ($sprite in $assets.Values) { $sprite.Dispose() }
}
