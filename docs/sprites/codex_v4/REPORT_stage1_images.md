# 단계 1 · 우리 모양 시안

## 만든 파일

| 파일 | 내용 |
|---|---|
| [pen_P1.png](pen_P1.png) | 88×88 투명 PNG. 정사각 영역에 맞춘 사선 시점 울타리 |
| [pen_P2.png](pen_P2.png) | 88×88 투명 PNG. 아이소메트릭 마름모 울타리 |
| [pen_compare_4x.png](pen_compare_4x.png) | 1248×832 비교도. 위는 P1, 아래는 P2. 각 행은 왼쪽부터 밝은 회색, 남색, 녹색 배경이며 칸마다 기존 B안 소 3마리를 배치했다. |
| REPORT_stage1_images.md | 이 보고서 |

## 디자인 판단 3줄

1. P1은 앞뒤 가로대를 수평으로 두고 뒤 모서리를 오른쪽으로 6px 옮겨 정사각 윤곽 안에서 깊이를 표현했다.
2. P2는 같은 목재와 두 줄 가로대를 마름모로 둘러 두 안의 실루엣을 비교할 수 있게 했다.
3. 두 안 모두 기둥 윗면에 밝은 나뭇결을 넣고 가장자리에 짙은 갈색을 써 세 배경에서 목재 윤곽을 살렸다.

## 실행 명령

저장소 루트에서 아래 PowerShell 블록을 실행했다. PNG는 새 파일로만 저장하므로 재현하려면 출력 파일이 없는 작업 사본을 사용한다.

<details>
<summary>픽셀 이미지 생성 명령 전체</summary>

```powershell
Add-Type -ReferencedAssemblies System.Drawing -TypeDefinition @'
using System;
using System.Drawing;
using System.Drawing.Imaging;
using System.IO;
using System.Collections.Generic;

public static class StageOne {
    static Color ink = ColorTranslator.FromHtml("#463327"), dark = ColorTranslator.FromHtml("#80543a"),
        wood = ColorTranslator.FromHtml("#ad7950"), light = ColorTranslator.FromHtml("#d9a66c"),
        cap = ColorTranslator.FromHtml("#edc78d");
    static void Pix(Bitmap b,int x,int y,Color c){ b.SetPixel(x,y,c); }
    static void Rail(Bitmap b,Point a,Point z,int offset){
        int dx=z.X-a.X, dy=z.Y-a.Y, n=Math.Max(Math.Abs(dx),Math.Abs(dy));
        for(int t=0;t<=n;t++){
            int x=a.X+(int)Math.Round(dx*t/(double)n), y=a.Y+(int)Math.Round(dy*t/(double)n)-offset;
            // Vertical side rails show their narrow outside face.
            if(Math.Abs(dx)<Math.Abs(dy)/2){
                for(int k=-1;k<=2;k++) Pix(b,x+k,y,k==-1||k==2?ink:k==0?light:dark);
            } else {
                for(int k=0;k<4;k++) Pix(b,x,y+k,k==0||k==3?ink:k==1?light:t%17==6?dark:wood);
            }
        }
    }
    static void Post(Bitmap b,Point p,int index){
        int x=p.X-2,y=p.Y-11;
        for(int j=1;j<=11;j++) for(int i=0;i<5;i++)
            Pix(b,x+i,y+j,i==0||i==4||j==11?ink:i==3?dark:i==1?light:wood);
        for(int i=1;i<=3;i++){ Pix(b,x+i,y,ink); Pix(b,x+i,y+1,cap); }
        Pix(b,x+2,y+2,light); Pix(b,x+2,y+4,dark);
        if(index%2==0) Pix(b,x+2,y+8,dark);
    }
    static void Edge(Bitmap b,Point a,Point z,int bays){
        Rail(b,a,z,9); Rail(b,a,z,4);
        for(int i=0;i<=bays;i++) Post(b,new Point(a.X+(int)Math.Round((z.X-a.X)*i/(double)bays),
            a.Y+(int)Math.Round((z.Y-a.Y)*i/(double)bays)),i);
    }
    static Bitmap Draw(int shape, Bitmap cow){
        var b=new Bitmap(88,88);
        var p=shape==0?new[]{new Point(8,13),new Point(84,13),new Point(78,85),new Point(2,85)}:
            new[]{new Point(44,19),new Point(85,47),new Point(44,75),new Point(2,47)};
        Edge(b,p[0],p[1],3); Edge(b,p[0],p[3],3);
        if(shape==0) Edge(b,p[1],p[2],3);
        if(cow!=null){
            var places=shape==0?new[]{new Point(16,20),new Point(48,40),new Point(25,65)}:
                new[]{new Point(32,21),new Point(14,35),new Point(41,40)};
            using(var g=Graphics.FromImage(b)) foreach(var loc in places) g.DrawImageUnscaled(cow,loc);
        }
        if(shape==1) Edge(b,p[1],p[2],3);
        Edge(b,p[3],p[2],3);
        return b;
    }
    static void Save(Bitmap b,string path){
        using(var s=new FileStream(path,FileMode.CreateNew)) b.Save(s,ImageFormat.Png);
    }
    public static void Run(string dir,string cowFile){
        Directory.CreateDirectory(dir);
        using(var cow=new Bitmap(cowFile)) using(var sheet=new Bitmap(312,208)){
            for(int row=0;row<2;row++){
                using(var fence=Draw(row,null)) Save(fence,Path.Combine(dir,"pen_P"+(row+1)+".png"));
                using(var scene=Draw(row,cow)) using(var g=Graphics.FromImage(sheet)){
                    string[] colors={"#d8d8d8","#1f2a3a","#4a6a3a"};
                    for(int col=0;col<3;col++){
                        using(var bg=new SolidBrush(ColorTranslator.FromHtml(colors[col])))
                            g.FillRectangle(bg,col*104,row*104,104,104);
                        g.DrawImageUnscaled(scene,col*104+8,row*104+8);
                    }
                }
            }
            using(var large=new Bitmap(sheet.Width*4,sheet.Height*4)){
                for(int y=0;y<large.Height;y++) for(int x=0;x<large.Width;x++) large.SetPixel(x,y,sheet.GetPixel(x/4,y/4));
                Save(large,Path.Combine(dir,"pen_compare_4x.png"));
            }
        }
    }
}
'@
[StageOne]::Run('docs/sprites/codex_v4','docs/sprites/codex_v3/B/cow.png')
```

</details>

## 확인 결과

- PNG를 다시 열어 두 시안의 크기와 투명 모서리를 확인했다. 세 PNG 모두 반투명 픽셀은 0개였다.
- 4배 비교도를 열어 여섯 칸 각각에서 소 세 마리와 울타리를 확인했다. 배경은 요청 순서대로 `#d8d8d8`, `#1f2a3a`, `#4a6a3a`를 사용했다.
- 변경 목록 확인 명령은 `git status --short --untracked-files=all`이다. 작업 전부터 요청서가 미추적 상태였다.

## 확인하지 못한 것

- 작업 환경에서 확인 가능한 모델 표기는 GPT-6 기반 Codex다. 세부 모델명(Astra/Sol)과 추론 강도는 확인할 수 없었다. 그림은 로컬 픽셀 그리기 명령으로 생성했다.
- 이 셸에서 Codex CLI를 찾을 수 없어 `/usage` 토큰 수를 확인하지 못했다.
- 실제 게임 오버레이에서의 표시와 움직이는 소의 가림은 확인하지 않았다.
