# Each frame is 10 x 12, with the foot anchor at the bottom centre (5, 12).
function New-BabySheet($shirt) {
    $palette = @{
        h='#413632'; l='#795f4d'; f='#fbceb1'; s='#d59e84'; c='#edab99'; e='#352e30'
        t=$shirt[0]; d=$shirt[1]; w='#f0ece0'; v='#d5c8b5'
    }
    $head = @(
        '..lhh...'
        '.flhffs.'
        'fffffffs'
        'fefffeff'
        'fcffffcs'
        '.fffffs.'
    )
    $body = @(
        '.ttftd.'
        'fttttds'
        '.tttdd.'
        '..wwvv.'
    )
    # The last two rows describe the legs from the fixed foot anchor.
    $poses = @(
        # baby_idle: crouched, extended
        @{lean=0; top=1; legs=@('..........','..ff..sf..')}
        @{lean=0; top=0; legs=@('...s..s...','..ff..sf..')}
        # baby_walk: weight on the left, pass, weight on the right, pass
        @{lean=-1; top=0; legs=@('...s.sf...','..ff......')}
        @{lean=0;  top=1; legs=@('..........','...f.ss...')}
        @{lean=1;  top=0; legs=@('...fs.s...','......ff..')}
        @{lean=0;  top=1; legs=@('..........','...ff.s...')}
    )
    $sheet = Canvas (10 * $poses.Count) 12
    for ($i = 0; $i -lt $poses.Count; $i++) {
        $pose = $poses[$i]
        $x = 10 * $i
        Stamp $sheet ($x + 1 + $pose.lean) $pose.top $head $palette
        Stamp $sheet ($x + 1) ($pose.top + $head.Count) $body $palette
        Stamp $sheet $x 10 $pose.legs $palette
    }
    return $sheet
}

function Save-BabyAssets($adults) {
    $blue = New-BabySheet $wardrobe.Timid.shirt
    $red = New-BabySheet $wardrobe.HotTempered.shirt
    Save $blue 'B/baby_blue'
    Save $red 'B/baby_red'
    # app: all 6 personalities, read as resident_baby_{sprite}.png
    foreach ($p in $wardrobe.PSObject.Properties) {
        Save (New-BabySheet $p.Value.shirt) "../../../app/src/assets/residents/resident_baby_$($p.Value.sprite)"
    }

    $idle = [Drawing.Rectangle]::new(0, 0, 10, 12)
    $blueIdle = $blue.Clone($idle, $blue.PixelFormat)
    $redIdle = $red.Clone($idle, $red.PixelFormat)
    $panelWidth = 80
    $preview = Canvas ($panelWidth * $backs.Count) 36
    for ($i = 0; $i -lt $backs.Count; $i++) {
        $x = $i * $panelWidth
        Rect $preview $x 0 $panelWidth $preview.Height $backs[$i]
        At $preview $adults.male_blue_2 ($x + 14) 30
        At $preview $blueIdle ($x + 31) 30
        At $preview $redIdle ($x + 47) 30
        At $preview $adults.female_red_2 ($x + 65) 30
    }
    Save $preview 'preview_baby_1x'
    $large = Canvas ($preview.Width * 4) ($preview.Height * 4)
    Blit $large $preview 0 0 4
    Save $large 'preview_baby_4x'
    foreach ($img in $blue,$red,$blueIdle,$redIdle,$preview,$large) { $img.Dispose() }
}
