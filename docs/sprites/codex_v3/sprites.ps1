function Stamp($img,$x,$y,$rows,$palette) {
    for($j=0;$j -lt $rows.Count;$j++){for($i=0;$i -lt $rows[$j].Length;$i++){
        $c=[string]$rows[$j][$i]
        if($c -ne '.'){ $img.SetPixel($x+$i,$y+$j,(Ink $palette[$c])) }
    }}
}
$animalGrids=@{
 cow=@(
 '..................h..h','.................nh..h','...wwwwwwwwww...bbwwwb',
 '..lLLLLLwwwwwbbwwLwwww','.bLLLwwwLwwwbbbwwwwbww','.bLwwwbbwwwbbbbwwwwwwpp',
 '.bwwwbbbbwwwbbbww.wwwppp','bbwwwwbbwwwwwwsss..sspp','b.swwwwwwwsssss',
 'b.sswwwwsssssss','..sssssssppssss','...ss.s..pp.ss','...sw.s.....sw.s',
 '...sw.b.....sw.b','...sw.......sw','...bb.......bb')
 pig=@(
 '...........s..s','...LLLLL..spsps','..LwwwwwLwwpww','..wwwwwwwwwwwb',
 'pwwwwwwwwwwwwwpp','pswwwwwwwwwwwwsp','..swwwwwwwwwsss','..sssswwwwwss',
 '...sssssssss','...sp.s..sp.s','...sp....sp','...bb....bb')
 hen=@('......rr','.....rRrr','.....LLw','b...LLwbp','bw.Lwwwpp',
 'bLwwwww','..Lwwws','..ssss','...p.p','..pp.pp')
}
function Animal($kind,$style){
    $w,$h=switch($kind){cow{24;16};pig{16;12};hen{10;10}}
    $pal=@{w='#e8dac2';L='#fff0d6';s='#b7aa99';b='#564842';p='#d39b87';h='#b69b6c';n='#f2dbac';r='#bd5543'}
    # PowerShell keys ignore case. All grid symbols use distinct letters.
    if($kind -eq 'pig'){$pal.w='#e6a69d';$pal.L='#f6c2ac';$pal.s='#c28280';$pal.p='#d58e88'}
    if($kind -eq 'hen'){$pal.p='#d39a56'}
    $img=[Drawing.Bitmap]::new($w,$h)
    Stamp $img 0 0 $animalGrids[$kind] $pal
    if($style -eq 'B'){
        switch($kind){
            cow {Stamp $img 5 4 @('bb..s','b..ss','...s.') $pal}
            pig {Stamp $img 3 3 @('Ls..','...s') $pal}
            hen {Stamp $img 3 5 @('Ls','s.') $pal}
        }
    }
    return $img
}
function Resident($sex,$color,$tones,$style){
    $male=$sex -eq 'male'
    $head=if($male){@(
        '................','.....hhhhhh.....','....hllhhhhk....','...hlhhhhhhkk...',
        '..hhhhffffhhkk..','..hhffffffffkk..','..hffeffffeffk..','..fffeffffeffs..',
        '..fccffffffccs..','...ffffmmffss...','....sfffffss....','......ssss......'
    )}else{@(
        '................','.....hhhhhh.....','....hllhhhhk....','...hlhhhhrhrk...',
        '..hhhfffrrurrk..','..hhfffffuhukk..','..hhfeffffefkk..','..hhfeffffefkk..',
        '..hhccffffcckk..','..hhfffmmfsskk..','..hhhfffffskkk..','..hhh.ssss.kkk..'
    )}
    $upper=if($male){@('....ttdssdtt....','...ttttddtttd...')}else{@('..hhttdssdttkk..','..hhtttddttdkk..')}
    $legs=if($male){@('...ddttttttdd...','...fsttttttfs...','....bbabbbbb....','....iiijjiii....','....ilj..jii....','....iij..jii....','....iij..jii....')}else{@('...ddbbabbbdd...','...fsnnnnnnfs...','....nnnnnnnn....','...nnnnnnnnnn...','...nnqnnnnqnn...','....ffs..sff....','....ffs..sff....')}
    $grid=$head+$upper+@('...ttdttttdtd...','...ttdttttdtd...')+$legs+@('...bbbb..bbbb...')
    $outfit=if($color -eq 'blue'){$wardrobe.Timid}else{$wardrobe.HotTempered}
    $pal=@{h='#413632';k='#312b2e';l='#795f4d';e='#352e30';f='#fbceb1';s='#d59e84';c='#edab99';m='#b87868';
        t=$outfit.shirt[0];d=$outfit.shirt[1];r='#f6d19a';u='#b88965';b='#57433b';a='#cdac71';i='#e0cba8';j='#b69c81';n='#8e6c55';q='#684f45'}
    $img=[Drawing.Bitmap]::new(16,24)
    Stamp $img 0 0 $grid $pal
    if($style -eq 'B'){
        Stamp $img 5 2 @('lh.l') $pal
        if($male){Stamp $img 5 19 @('ji','i.') $pal}else{Stamp $img 5 18 @('q.n','n.q') $pal}
    }
    if($tones -eq 3){
        $pal.a=if($color -eq 'blue'){'#89a9e8'}else{'#ed8b79'}
        Stamp $img 6 14 @('aa','a.') $pal
    }
    return $img
}

