# Each stamp contains opaque interior pixels. A single cardinal outline around
# the assembled silhouette joins the neck, body and far legs at their seams.
function Write-Livestock($directory) {
    $pigment = @{
        o='#51433e'; w='#e8dac2'; l='#fff0d6'; s='#b7aa99'
        b='#70605a'; d='#564842'; h='#cba978'; p='#d39b87'
        a='#e6a69d'; i='#f6c2ac'; z='#c28280'; n='#d58e88'
        r='#bd5543'; t='#e47958'; g='#d39a56'; e='#302b2a'
    }
    $colors = @{}
    foreach ($key in $pigment.Keys) {
        $colors[$key] = [Drawing.ColorTranslator]::FromHtml($pigment[$key])
    }

    function Stamp-Livestock($x, $y, $rows) {
        for ($j = 0; $j -lt $rows.Count; $j++) {
            for ($i = 0; $i -lt $rows[$j].Length; $i++) {
                $symbol = [string]$rows[$j][$i]
                if ($symbol -ne '.') {
                    $pixels[($x+$i),($y+$j)] = $symbol
                }
            }
        }
    }

    foreach ($species in 'cow','pig','chicken') {
        $width,$height = switch ($species) {
            cow {24;16}
            pig {16;12}
            chicken {10;10}
        }
        $sheet = [Drawing.Bitmap]::new(($width*6),$height)
        try {
            for ($frame = 0; $frame -lt 6; $frame++) {
                $pixels = [string[,]]::new($width,$height)
                $rest = $frame -eq 5
                $grazing = $frame -in 3,4
                switch ($species) {
                    cow {
                        $bodyY = if ($rest) {7} else {4}
                        # Tail and four legs sit behind the barrel.
                        Stamp-Livestock 1 ($bodyY+1) @('.b','.s','s','b','d')
                        if ($rest) {
                            Stamp-Livestock 4 13 @('ssbdd....ssbdd')
                        } else {
                            $legs = switch ($frame) {
                                1 {@('..s..b.....s..b','..s.b.....s...b','.ss.d.....s....d','.dd......dd')}
                                2 {@('..b.s.....b..s','..b..s...b...s','.dd..ss..d....s','.....dd.......dd')}
                                default {@('..s..b.....s..b','..w..b.....w..b','..w..d.....w..d','..dd.......dd')}
                            }
                            Stamp-Livestock 2 11 $legs
                        }
                        Stamp-Livestock 3 $bodyY @(
                            '.llllwwwbbbw', 'lwlwwwbbbbwww', 'wbbwwwwbbwwwsw',
                            'wbbbwwwwwwwssw','sbbbwwwwwwsssw','.swwwssswwwss',
                            '..ssssssppss'
                        )
                        if ($grazing) {
                            $headY = if ($frame -eq 3) {6} else {7}
                            Stamp-Livestock 14 $headY @(
                                'wb....h','wbb..wh','swbbwww','.swwwbw',
                                '..wwwew','...wwww','....pppn','.....np'
                            )
                        } else {
                            $headY = if ($rest) {4} else {1}
                            Stamp-Livestock 13 $headY @(
                                '....h..h','...bhlwh','..pbwwwb','..wwlwew',
                                '.wwwwwww','swwwsswppp','ssws..spnp'
                            )
                        }
                    }
                    pig {
                        $bodyY = if ($rest) {5} else {3}
                        Stamp-Livestock 1 ($bodyY+1) @('ii','n.','.n')
                        if ($rest) {
                            Stamp-Livestock 4 10 @('znn...znn')
                        } else {
                            $legs = switch ($frame) {
                                1 {@('.z.z...z.z','.n.z..n...z','dd....d')}
                                2 {@('z..z...z.z','z...n.z..n','....d.....d')}
                                default {@('.z.z...z.z','.n.z...n.z','.d.....d')}
                            }
                            Stamp-Livestock 2 8 $legs
                        }
                        Stamp-Livestock 3 $bodyY @(
                            '.iiiii','iiaaaiai','iaaaaaaaa','aaanaaaaz',
                            '.zaaaaazz','..zzzzzz'
                        )
                        if ($grazing) {
                            $headY = if ($frame -eq 3) {4} else {5}
                            Stamp-Livestock 9 $headY @('n..i','inai','aaaaz','.aaea','..aann','...nin')
                        } else {
                            $headY = if ($rest) {4} else {1}
                            Stamp-Livestock 9 $headY @('i..i','inia','aaaa','aaea','zaaain','.zznnn')
                        }
                    }
                    chicken {
                        if ($rest) {
                            Stamp-Livestock 1 4 @('b....tr','bw..llw','.slwweg','.wwwws','..sss')
                        } elseif ($grazing) {
                            if ($frame -eq 3) {
                                Stamp-Livestock 1 2 @('b','bl.ll','slwwww','.lwwwwr','.sswwler','..g.g.wg','..g.gg')
                            } else {
                                Stamp-Livestock 1 2 @('b','bl','slwll','.lwwww','.sswwwr','..g.gler','.gg.g.wg')
                            }
                        } else {
                            $feet = switch ($frame) {
                                1 {'.gg..gg'}
                                2 {'...gg.g'}
                                default {'..gg.gg'}
                            }
                            Stamp-Livestock 1 1 @('.....tr','....llw','b...lweg','bw.llww','slwlwww','.lwwwws','..sssg')
                            Stamp-Livestock 1 8 @($feet)
                        }
                    }
                }
                for ($y = 0; $y -lt $height; $y++) {
                    for ($x = 0; $x -lt $width; $x++) {
                        $ink = $pixels[$x,$y]
                        if (!$ink) {
                            if (($x -gt 0 -and $pixels[($x-1),$y]) -or
                                ($x+1 -lt $width -and $pixels[($x+1),$y]) -or
                                ($y -gt 0 -and $pixels[$x,($y-1)]) -or
                                ($y+1 -lt $height -and $pixels[$x,($y+1)])) {
                                $ink = 'o'
                            }
                        }
                        if ($ink) {
                            $sheet.SetPixel(($frame*$width+$x),$y,$colors[$ink])
                        }
                    }
                }
            }
            $sheet.Save((Join-Path $directory "livestock_${species}.png"),[Drawing.Imaging.ImageFormat]::Png)
        } finally {
            $sheet.Dispose()
        }
    }
}
