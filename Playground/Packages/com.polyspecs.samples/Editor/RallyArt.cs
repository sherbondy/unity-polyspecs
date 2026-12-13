using System;
using System.Collections.Generic;
using UnityEngine;

namespace PolySpecs.Arcade.Editor
{
    public static partial class ArcadeBuilder
    {
        // The road line and EdgeCollider2D share one path. All art is drawn
        // once in the Editor, leaving only sprite transforms on the glasses.
        sealed partial class SpriteArt
        {
            void Pine(float x, float y, float h, string ink)
            {
                for (int i = 0; i < 4; i++)
                {
                    float t = y + h * (.08f + .16f * i), half = h * (.21f - .033f * i);
                    Path(ink, x - half, t, x, t + .44f * h, x + half, t);
                }
                Path(ink, x - .028f*h, y, x, y + h, x + .028f*h, y);
            }

            void Pill(string color, float x, float y, float w, float h, float r)
            {
                float left=x-w/2,right=x+w/2,low=y-h/2,high=y+h/2;
                Path(color,left+r,low,right-r,low,right-r,high,left+r,high);
                Path(color,left,low+r,right,low+r,right,high-r,left,high-r);
                foreach(float u in new[]{left+r,right-r})foreach(float v in new[]{low+r,high-r})
                    Oval(u,v,r,r,color);
            }

            void Ridge(System.Random rng, string color, float baseY, float amplitude, float phase, int trees)
            {
                var path=new List<float>{0,0};
                float Y(float x) => baseY + amplitude * (.65f*Mathf.Sin(x*.011f+phase) +
                    .24f*Mathf.Sin(x*.027f-phase)+.15f*Mathf.Cos(x*.051f));
                for(int i=0;i<=128;i++){
                    path.Add(i*10);path.Add(Y(i*10)+rng.Next(-3,4));
                }
                path.Add(1280);path.Add(0);
                Path(color,path.ToArray());
                for(int i=0;i<trees;i++){
                    float x=rng.Next(1280);
                    float height=rng.Next(9,35)*(1+Mathf.Abs(x-640)/460f);
                    Pine(x,Y(x)-height*.18f,height,color);
                }
            }

            public static Texture2D Pass(Vector2[] track)
            {
                var art=new SpriteArt(1280,720){clipHeight=720};
                var random=new System.Random(719);
                var amber=C("FFBC62");var coral=C("F96968");var violet=C("734582");var dark=C("242754");
                var halo=C("FFE195");
                for(int j=0;j<art.height;j++){
                    float y=(float)j/art.samples;
                    var sky=Color.Lerp(amber,coral,(y-345)/102);
                    sky=Color.Lerp(sky,violet,Mathf.SmoothStep(0,1,(y-419)/198));
                    sky=Color.Lerp(sky,dark,Mathf.SmoothStep(0,1,(y-520)/167));
                    for(int i=0;i<art.width;i++){
                        float dx=(float)i/art.samples-862,dy=y-445;
                        float f=Mathf.Max(0,1-(dx*dx+dy*dy)/84000);
                        art.Pixel(i,j,Color.Lerp(sky,halo,.65f*f*f*f));
                    }
                }
                for(int i=0;i<120;i++){
                    float x=random.Next(12,1268),y=random.Next(477,714);
                    float r=.4f+.5f*random.Next(3);
                    art.Oval(x,y,r,r,"FFF6E491");
                }
                art.Glint(381,546,5,"FFF9DC");art.Glint(1178,591,4,"F9DBCC");
                art.Glint(170,631,3,"FFCEAC");art.Glint(1046,538,3,"FFF2C5");
                art.Path("F5A483",227,503,309,537,232,502,209,487);
                art.Oval(220,496,2,2,"FFF1D6");
                art.Oval(862,445,111,111,"FFBC6126");
                art.Oval(862,445,91,91,"FFDF83",0,"FFF5CF");
                for(int i=0;i<5;i++){
                    float y=440-13*i,w=198-8*i;
                    art.Path("F9915988",862-w/2,y,862+w/2,y,862+w/2,y+2+i,862-w/2,y+2+i);
                }
                for(int i=0;i<23;i++){
                    float x=random.Next(1280),y=random.Next(389,530),w=random.Next(45,225);
                    art.Path("FFE1A84A",x-w,y,x-w*.45f,y+2,x,y+5,x+w*.18f,y+1);
                }
                art.Path("D45B70",0,220,0,489,78,469,126,485,235,402,362,454,417,425,
                    520,468,680,373,814,396,953,351,1110,451,1210,430,1280,506,1280,200);
                art.Path("8D406C",0,179,0,449,126,397,273,451,406,361,550,404,690,335,
                    815,362,923,396,1000,415,1101,487,1170,467,1280,502,1280,180);
                art.Path("E98679",252,434,273,451,328,414,290,429,294,424,273,436);
                art.Path("EB907B",1025,433,1101,487,1159,469,1114,473,1122,463,1092,472,1077,454,1074,458);
                art.Ridge(random,"6E3864",331,48,1.3f,119);
                art.Ridge(random,"402C56",299,49,2.5f,154);
                art.Ridge(random,"252648",257,52,.75f,170);
                foreach(var x in new[]{18,57,86,116,1182,1219,1260})
                    art.Pine(x,218,random.Next(132,257),"20203F");

                var edge=new List<float>();var basePath=new List<float>{0,0};
                foreach(var p in track){edge.Add(640+p.x*100);edge.Add(360+p.y*100);}
                basePath.AddRange(edge);basePath.Add(1280);basePath.Add(0);
                art.Path("151E35",basePath.ToArray());
                for(int i=0;i<220;i++){
                    int x=random.Next(1280),y=random.Next(158,230),r=random.Next(1,6);
                    art.Path("27314B",x-r,y,x,y+r,x+r*2,y+2,x+r,y-r);
                }
                art.Trail("3C3557",16,edge.ToArray());
                art.Trail("AB5558",8,edge.ToArray());
                art.Trail("FFC76E",3.7f,edge.ToArray());
                for(int j=0;j<edge.Count;j+=4)
                    art.Oval(edge[j],edge[j+1]-11,2,2,"FFCD7A");
                // The top and bottom rails are part of the single background.
                art.Pill("171D38",640,657,1224,83,25);
                art.Pill("28315A",640,656,556,58,18);
                art.Pill("364266",640,159,1195,2,1);
                art.Pill("F98956",67,657,9,36,4);
                art.Pill("FFCE73",84,657,9,24,4);
                for(int i=0;i<5;i++)art.Pill("394864",640-28+i*14,21,7,4,2);
                var border=C("F8C18A");
                for(int y=0;y<art.height;y++)for(int x=0;x<art.width;x++){
                    float dx=Mathf.Max(0,Mathf.Abs((x+.5f)/art.samples-640)-592);
                    float dy=Mathf.Max(0,Mathf.Abs((y+.5f)/art.samples-360)-312);
                    float rr=dx*dx+dy*dy;
                    if(rr>48*48)art.pixels[y*art.width+x]=Color.clear;
                    else if(rr>45*45)art.pixels[y*art.width+x]=border;
                }
                return art.Texture("Sunset pass");
            }

            public static Texture2D RallyAtlas()
            {
                var a=new SpriteArt(768,512,2){clipHeight=512};
                const string body="36E5CF",foam="B6FFF0",shade="15798C",deep="101931";
                // Profile of the body. The two wheels rotate independently.
                a.Path(deep,13,85,24,147,102,162,138,205,238,205,272,163,346,149,367,125,376,86,333,68,50,68);
                a.Path(shade,24,108,34,144,112,149,146,195,234,195,269,153,345,139,356,111,357,87,315,80,60,80);
                a.Path(body,22,126,40,149,116,152,141,198,238,198,265,154,345,143,362,114,258,99,139,98,77,119);
                a.Path(foam,37,149,105,169,128,192,142,198,238,198,249,186,147,186,120,149,24,142);
                a.Path(deep,137,152,155,186,229,186,253,152);
                a.Path("47769A",152,159,163,181,183,181,167,159);
                a.Path("344A6A",196,159,201,181,225,181,240,159);
                a.Path("FA8A4A",31,124,105,126,128,104,48,104);
                a.Path("FFCB56",240,132,333,132,342,112,234,111);
                a.Pill(deep,188,122,26,9,4);
                a.Pill("FFF5B5",351,131,24,12,5);
                a.Pill("FF7046",26,138,17,19,5);
                a.Pill(deep,188,204,97,9,3);
                a.Pill("FFD05A",187,212,57,10,4);
                a.Trail(deep,3,124,196,99,234);a.Oval(99,234,6,6,"FF724A");
                a.Pill("EDF1E4",193,86,102,7,3);
                foreach(float x in new[]{84,300}){
                    a.Oval(x,74,62,62,deep);
                    a.Oval(x,74,53,53,"394758");
                }
                // Tire and asymmetric hub make suspension and spin visible.
                a.Oval(468,91,72,72,deep);
                for(int i=0;i<18;i++){
                    float r=i*20*Mathf.Deg2Rad;
                    a.Oval(468+69*Mathf.Cos(r),91+69*Mathf.Sin(r),7,9,deep,i*20+12);
                }
                a.Oval(468,91,49,49,"697790");a.Oval(468,91,41,41,"222B45");
                a.Oval(468,91,32,32,foam);a.Oval(468,91,25,25,shade);
                for(int i=0;i<3;i++){
                    float r=i*120*Mathf.Deg2Rad;
                    a.Trail(foam,5,468,91,468+25*Mathf.Cos(r),91+25*Mathf.Sin(r));
                }
                a.Oval(468,91,10,10,"FF944C");
                a.Oval(494,111,5,5,"FFFFFF");

                a.Pill("FFCF62",652,123,63,69,20);
                a.Path("FFCF62",615,122,689,122,652,71);
                a.Path("FFF9C3",623,124,681,124,652,88);
                a.Pill(deep,652,138,46,26,9);
                a.Pill(foam,652,138,30,8,4);

                string[] colors={"2C3857","F7926B","4DE9C0","2C3857"};
                for(int i=0;i<4;i++){
                    float x=190+(i%2)*384,y=317+(i/2)*124;
                    a.Pill("0B142C",x,y-3,352,112,30);
                    a.Pill(colors[i],x,y,350,108,28);
                    a.Pill(i==1?"FFC594":i==2?"9CFFE0":"495875",x,y+47,282,4,2);
                }
                a.Oval(636,218,33,33,"FFF2AF12");a.Oval(636,218,25,25,"F8D97A1D");
                a.Oval(636,218,17,17,"FFF6D276");a.Oval(636,218,11,11,"FFF9D9");
                return a.Texture("Dusk rally");
            }
        }
    }
}
