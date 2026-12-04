# A layer is a character grid in the ground plane. z increases upwards.
# Each material has a top, sun-facing, and shaded face.
$materials = @{
    t=@('#edc781','#c79658','#a47343'); h=@('#ffe0a0','#d8ab68','#b4844d')
    r=@('#c69b64','#a5754c','#865c42'); w=@('#bc8b67','#966b50','#745043')
    b=@('#92725c','#775746','#5a4340'); p=@('#edd4a6','#dbb888','#b28c70')
    s=@('#a3a5a1','#838988','#61696c'); n=@('#bec0b5','#999e96','#747f7e')
    d=@('#66504a','#4f4140','#3e3537'); g=@('#e8b367','#bb8b51','#956741')
    i=@('#a7c8c0','#79a19c','#567478'); e=@('#d77a42','#a64b38','#783d35')
}
function New-Model($name) {
    $nx,$ny,$nz = switch ($name) {
        hut {14;13;16}; house {12;10;13}; site {12;10;5}
        pen {17;16;5}; hearth {9;8;3}
    }
    $layers = for ($z=0;$z -lt $nz;$z++) {
        $rows = for ($y=0;$y -lt $ny;$y++) {
            $row = for ($x=0;$x -lt $nx;$x++) {
                $tile='.'
                $edge=$x -in 0,($nx-1) -or $y -in 0,($ny-1)
                $corner=$x -in 0,($nx-1) -and $y -in 0,($ny-1)
                switch ($name) {
                    {$_ -in 'hut','house'} {
                        $eave=if ($name -eq 'hut'){8}else{6}
                        $mid=[math]::Floor($nx/2)
                        $wall=$x -in 1,($nx-2) -or $y -in 1,($ny-2)
                        if (!$edge -and $wall -and $z -lt $eave) {
                            $tile='p'
                            if ($z -lt 2){$tile='s'}
                            if ($x -in 1,($nx-2) -and $y -in 1,($ny-2)){$tile='b'}
                            if ($y -eq $ny-2 -and [math]::Abs($x-$mid) -le 1 -and $z -lt 5){$tile='d'}
                            if ($x -eq $nx-2 -and $y -in 3,4,5 -and $z -in 3,4){$tile=if($y -eq 4){'b'}else{'i'}}
                            if ($y -eq $ny-2 -and $x -eq 3){$tile='w'}
                        }
                        $rise=[math]::Min($x,$nx-1-$x)
                        if($name -eq 'hut'){$rise=[math]::Min($rise,1+[math]::Min($y,$ny-1-$y))}
                        if($tile -eq 'p' -and $z -eq 5){$tile='w'}
                        if ($z -eq $eave+$rise){$tile=if($rise -eq $mid-1){'r'}else{'t'}}
                        elseif ($y -in 1,($ny-2) -and $z -ge $eave -and $z -lt $eave+$rise){$tile=if($x -eq $mid){'b'}else{'p'}}
                        if ($name -eq 'hut' -and $x -in 9,10 -and $y -in 2,3 -and $z -in 10..14){$tile=if($z -eq 14){'n'}else{'s'}}
                    }
                    site {
                        if ($edge -and $z -eq 0){$tile='s'}
                        if ($corner){$tile='w'}
                        if ($x -in 3..8 -and $y -in 3,5 -and $z -lt 2){$tile='r'}
                    }
                    pen {
                        $post=($x -in 0,4,8,12,16 -and $y -in 0,15) -or ($y -in 0,4,8,12,15 -and $x -in 0,16)
                        if ($edge -and $z -in 1,3){$tile='w'}
                        if ($post){$tile=if($z -eq 4){'r'}else{'b'}}
                    }
                    hearth {
                        $dist=(($x-4)/4.4)*(($x-4)/4.4)+(($y-3.5)/4.0)*(($y-3.5)/4.0)
                        if ($dist -le 1.22 -and $dist -ge 0.45 -and $z -lt 2){$tile='s'}
                        if ($dist -lt 0.45 -and $z -eq 0){$tile=if($y%2){'e'}else{'d'}}
                    }
                }
                $tile
            }
            -join $row
        }
        ,$rows
    }
    return ,$layers
}
function Draw-Model($name,$style) {
    $layers=New-Model $name
    $ny=$layers[0].Count; $nx=$layers[0][0].Length
    $zmax=$layers.Count
    $depth=if($name -eq 'pen'){2}else{1}
    $img=[Drawing.Bitmap]::new((2*($nx+$ny)),(($nx+$ny)*$depth+2*$zmax+2))
    for($z=0;$z -lt $zmax;$z++){for($y=0;$y -lt $ny;$y++){for($x=0;$x -lt $nx;$x++){
        $k=[string]$layers[$z][$y][$x]; if($k -eq '.'){continue}
        $u=2*($ny+$x-$y)-2; $v=($x+$y)*$depth+2*($zmax-1-$z)
        $grain=($x*13+$y*7+$z*3)%11
        $key=$k
        if ($style -eq 'B'){
            if($k -eq 't' -and ($y+2*[math]::Floor($x/2))%5 -eq 1){$key='h'}
            if($k -eq 't' -and ($y + 3*[math]::Floor($x/3))%7 -in 2,3){$key='r'}
            if($k -eq 's' -and $grain -lt 4){$key='n'}
        }
        $top,$left,$right=$materials[$key]
        # Stepped 2:1 diamond, two-pixel tall faces. Shared edges tile exactly.
        foreach($dx in 0..3){
            $inner=$dx -in 1,2
            $start=if($inner){0}else{1}
            $end=if($inner){2*$depth}else{1+$depth-1}
            $face=if($dx -lt 2){$left}else{$right}
            for($dy=$start;$dy -lt $end;$dy++){$img.SetPixel($u+$dx,$v+$dy,(Ink $top))}
            foreach($dy in $end,($end+1)){$img.SetPixel($u+$dx,$v+$dy,(Ink $face))}
        }
        if($style -eq 'B' -and $grain -lt 3 -and $k -in 'w','b','r','p'){
            $img.SetPixel($u+2,$v+1,(Ink $left))
        }
    }}}
    return $img
}


