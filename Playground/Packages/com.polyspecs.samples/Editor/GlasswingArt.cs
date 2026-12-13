using System;
using System.Collections.Generic;
using UnityEngine;

namespace PolySpecs.Arcade.Editor
{
    public static partial class ArcadeBuilder
    {
        sealed partial class SpriteArt
        {
            // A chain of cubic arcs closes into one stained glass cell.
            void Pane(string color,float x,float y,params float[] arcs)
            {
                var p=new List<float>{x,y};
                for(int k=0;k<arcs.Length;k+=6){
                    for(int i=1;i<=18;i++){
                        float t=i/18f,s=1-t;
                        p.Add(s*s*s*x+3*t*s*s*arcs[k]+3*t*t*s*arcs[k+2]+t*t*t*arcs[k+4]);
                        p.Add(s*s*s*y+3*t*s*s*arcs[k+1]+3*t*t*s*arcs[k+3]+t*t*t*arcs[k+5]);
                    }
                    x=arcs[k+4];y=arcs[k+5];
                }
                Path(color,p.ToArray());
            }
            void Wing(bool cool)
            {
                const string line="201C50",edge="393378",shine="FFFBD7";
                string main=cool?"5CF3D8":"FF936B",tip=cool?"CCFFB0":"FFEA83",dark=cool?"2669CC":"A83E96",
                    mid=cool?"24B6CA":"F35871",low=cool?"2859AC":"B53878",high=cool?"A3FFDC":"FFD895";
                Pane(line,7,115, 35,99,54,57,80,32, 120,-7,173,0,191,35, 202,53,200,80,175,104, 109,136,28,125,7,115);
                Pane(edge,14,115, 79,88,79,31,127,19, 180,4,211,65,167,99, 131,120,52,123,14,115);
                Pane(dark,25,113, 87,81,80,40,128,31, 147,27,168,33,175,58, 193,108,133,114,25,113);
                Pane(main,23,114, 62,94,82,53,107,44, 115,39,122,42,117,51, 103,76,64,101,23,114);
                Pane(mid,35,112, 73,98,118,68,125,49, 136,28,161,50,149,68, 136,94,89,104,35,112);
                Pane(high,48,113, 104,103,145,92,155,77, 168,60,184,83,161,97, 141,111,91,114,48,113);
                Pane(tip,130,35, 162,35,181,58,176,75, 171,54,158,43,130,35);
                for(int i=0;i<5;i++){
                    float a=(-96+21*i)*Mathf.Deg2Rad;
                    Oval(136+54*Mathf.Cos(a),67+54*Mathf.Sin(a),3,4,i%2==0?shine:high,i*15);
                }
                Pane(line,7,109, 19,141,59,171,115,191, 149,204,219,241,263,225, 294,213,260,157,228,132,
                    191,101,121,92,76,96, 38,98,23,106,7,109);
                Pane(edge,15,113, 49,165,118,176,173,204, 235,236,297,234,246,166,
                    211,117,168,105,119,103, 61,100,31,106,15,113);
                Pane(dark,14,113, 95,177,137,181,194,205, 244,224,274,221,233,168, 205,132,132,104,14,113);
                Pane(main,20,117, 44,156,114,176,149,188, 152,179,141,167,129,162, 89,147,56,132,20,117);
                Pane(tip,23,119, 50,152,117,175,149,188, 131,176,85,160,56,142, 43,132,31,124,23,119);
                Pane(tip,156,190, 178,201,228,225,253,216, 217,197,193,185,154,174, 147,175,161,185,156,190);
                Pane(main,27,115, 74,134,114,152,141,161, 161,167,167,150,147,142, 113,129,71,119,27,115);
                Pane(mid,170,168, 190,184,222,186,231,194, 222,167,188,148,169,151, 163,153,172,160,170,168);
                Pane(high,30,111, 87,117,130,132,160,135, 171,136,174,123,157,119, 112,107,51,105,30,111);
                Pane(tip,195,150, 212,157,230,174,248,199, 243,176,222,149,195,150);
                Pane(low,60,106, 136,106,200,115,230,151, 194,97,115,96,60,106);
                foreach(var p in new[]{new Vector2(216,211),new Vector2(239,218),new Vector2(257,207),
                    new Vector2(254,190),new Vector2(241,169),new Vector2(226,151),new Vector2(178,122),
                    new Vector2(140,104),new Vector2(114,101)})
                    Oval(p.x,p.y,3.1f,2.2f,shine,27);
                Oval(129,65,15,14,line);Oval(129,65,11,10,tip);Oval(131,65,7,7,line);Oval(133,67,3,3,shine);
                Glint(84,135,7,shine);Glint(168,184,5,shine);
            }

            void Bloom(bool cool)
            {
                string edge=cool?"259FA9":"CB4669",a=cool?"5EEADC":"FF9274",b=cool?"E1FFBE":"FFF0A4";
                Oval(61,61,60,60,cool?"3CFADA1C":"FF8C641C");
                for(int j=0;j<2;j++)for(int i=0;i<8;i++){
                    float t=45*i+22.5f*j,r=t*Mathf.Deg2Rad;
                    float d=j==0?34:28;
                    float x=61+d*Mathf.Cos(r),y=61+d*Mathf.Sin(r);
                    Oval(x,y,j==0?22:19,j==0?12:10,"1F2145",t);
                    Oval(x,y,j==0?20:17,j==0?10:8,edge,t,j==0?a:b);
                    Oval(x,y,10,1.6f,b,t);
                }
                Oval(61,61,29,29,"1B1944");
                Oval(61,61,25,25,b);Oval(61,61,22,22,"212252");
                for(int j=0;j<8;j++){
                    float t=j*Mathf.PI/4;
                    Oval(61+18*Mathf.Cos(t),61+18*Mathf.Sin(t),1.8f,1.8f,a);
                }
                Glint(61,61,10,b);
            }

            void LightGem(bool cool)
            {
                string a=cool?"16C5B5":"FE6165",b=cool?"CBFFE5":"FFF1A8";
                Oval(61,61,59,59,cool?"3CFADA28":"FF8C6432");
                Oval(61,61,48,48,"FBFBFF4F");
                Oval(61,61,42,42,"1A183F");
                Oval(61,61,37,37,b);
                Oval(61,61,32,32,a,0,b);
                Oval(61,61,24,24,"222050");
                Glint(61,61,18,"FFFCDB");
            }
            // Quiet sky behind the play area. Concentrate silhouettes and
            // flower details near the sides so neither hand covers the HUD.
            public static Texture2D Nocturne()
            {
                var a=new SpriteArt(960,600){clipHeight=600};
                var random=new System.Random(255);
                Color top=C("121537"),plum=C("403274"),aqua=C("35869C"),faint=C("70B7BC");
                Color light=C("9AFADB"),water=C("2B638C");
                for(int j=0;j<a.height;j++){
                    float y=(float)j/a.samples;
                    var c=Color.Lerp(aqua,plum,Mathf.SmoothStep(0,1,(y-183)/275));
                    c=Color.Lerp(c,top,Mathf.SmoothStep(0,1,(y-360)/208));
                    if(y<194)c=Color.Lerp(top,water,Mathf.SmoothStep(0,1,y/205));
                    for(int i=0;i<a.width;i++){
                        float x=(float)i/a.samples,dx=x-652,dy=y-440;
                        float f=Mathf.Max(0,1-(dx*dx+dy*dy)/79000);
                        float veil=.125f+.125f*Mathf.Cos(x*.018f+.3f*Mathf.Sin(x*.021f)+(y-140)*.008f);
                        a.Pixel(i,j,Color.Lerp(Color.Lerp(c,faint,veil*Mathf.Clamp01(1-Mathf.Abs(y-314)/194)),light,.42f*f*f*f));
                    }
                }
                for(int i=0;i<200;i++){
                    float x=random.Next(960),y=random.Next(223,551);
                    float r=random.Next(2,12)*.13f;
                    if(i%15==0)a.Glint(x,y,3.6f,"BFFFD8");
                    else a.Oval(x,y,r,r,"EBF4FCAA");
                }
                a.Oval(652,440,94,94,"CBFFCF0D");
                a.Oval(652,440,71,71,"CBFFCF12");
                a.Oval(652,440,52,52,"CBFFCF15");
                a.Pane("FBFFE4",640,483, 607,471,594,435,616,410, 642,381,684,400,696,430,
                    683,414,652,416,639,434, 627,448,628,468,640,483);
                a.Glint(664,453,7,"F4FFD4");
                a.Glint(680,467,3.4f,"FFF4BD");
                // Wisps
                for(int i=0;i<15;i++){
                    float x=random.Next(0,945),y=random.Next(237,411);
                    a.Pane("C6DDF51F",x-130,y, x-45,y+1,x-33,y+22,x+45,y+6,x+75,y+2,x+115,y+3,x+190,y,
                        x+66,y-2,x+35,y-4,x-130,y);
                }
                a.Path("484378",0,350,125,243,193,269,241,223,334,260,421,207,515,243,594,216,712,291,761,264,
                    841,327,910,294,960,342,960,180,0,180);
                a.Path("605487",0,328,78,275,193,269,175,258,239,215,148,238,0,215);
                a.Path("6D5B92",621,215,712,291,707,264,764,242,727,228);
                a.Path("3C396D",0,289,96,318,139,276,235,237,306,227,457,193,588,197,676,233,736,246,902,326,960,267,960,180,0,180);
                a.Path("373864",0,227,175,195,341,187,558,179,692,207,830,235,960,263,960,170,0,170);
                a.Path("83DDD44D",219,171,482,184,778,172);
                for(int i=0;i<122;i++){
                    float x=random.Next(39,922),y=random.Next(54,174),w=random.Next(7,47);
                    a.Oval(x,y,w,.55f+random.Next(2)*.3f,i%3==0?"76D6BF43":"758EBD3D");
                }
                for(int i=0;i<25;i++){
                    float y=random.Next(91,173),x=647+random.Next(-41,40);
                    a.Oval(x,y,random.Next(6,27),1.2f,"ABFFC97A");
                }
                foreach(var sign in new[]{1,-1}){
                    float edge=sign==1?0:960;
                    for(int i=0;i<28;i++){
                        float x=8*i,h=68+random.Next(30,146)*(1-i/33f);
                        a.Pine(edge+sign*x,183-.35f*x,h,"272D57");
                    }
                    a.Pane("191E45",edge,326,edge+sign*57,230,edge+sign*73,168,edge+sign*334,123,
                        edge+sign*301,108,edge+sign*153,121,edge+sign*165,0,edge,0,edge,0,edge,326);
                    for(int k=0;k<3;k++){
                        float h=495-76*k,w=54+19*k;
                        string ink=k==0?"172044":"162042";
                        a.Pane(ink,edge,40,edge+sign*7,220,edge+sign*w,245,edge+sign*w,h,edge+sign*(w+7),h+1,edge+sign*(w+33),139,edge,40);
                        for(int i=0;i<12;i++){
                            float x=edge+sign*w*(.31f+i*.06f),y=151+(h-157)*i/12;
                            float r=random.Next(20,48)*(1-i*.033f);
                            a.Oval(x+sign*(r*.41f),y,r,8,ink,sign*(24+i*2),i%2==0?"214365":"2B416B");
                            a.Oval(x-sign*(r*.32f),y+12,r,10,ink,sign*(-51-i*2),"20516C");
                        }
                    }
                    for(int i=0;i<36;i++){
                        float x=edge+sign*random.Next(8,265),y=33+random.Next(25,171)*(1-Mathf.Abs(x-edge)/314);
                        float r=random.Next(16,53);
                        a.Oval(x,y,r*.32f,r,"18183C",random.Next(-55,55),i%4==0?"245A6A":"313064");
                        if(i%3==0){
                            for(int j=0;j<5;j++){
                                float t=j*72*Mathf.Deg2Rad;
                                a.Oval(x+6*Mathf.Cos(t),y+6*Mathf.Sin(t),7,4,"A8478C",72*j,"EF8391");
                            }
                            a.Oval(x,y,3,3,"FFC890");
                        }
                    }
                }
                a.Path("111833",0,0,0,91,92,122,232,50,310,46,432,31,586,47,733,30,822,77,960,112,960,0);
                for(int k=0;k<180;k++){
                    float x=random.Next(960),y=random.Next(10,140);
                    float h=(.25f+Mathf.Abs(x-480)/570)*(random.Next(18,75));
                    a.Oval(x,y*.39f,7,h,"101230",random.Next(-59,59),k%4==0?"21355C":"1B2046");
                }
                for(int k=0;k<49;k++){
                    float x=random.Next(40,915),y=random.Next(72,308);
                    a.Oval(x,y,5,5,"E6FFA817");
                    a.Oval(x,y,1.6f,1.6f,"F6F093DC");
                }
                // Fixed contrast around the controls and instructional copy.
                a.Pill("111535C9",480,53,522,55,27);
                return a.Texture("Nocturne");
            }
            public static Texture2D GlassAtlas()
            {
                var a=new SpriteArt(768,512,3){clipHeight=240};
                a.Wing(true);
                a.yOffset=256;a.Wing(false);
                a.xOffset=294;a.yOffset=4;a.clipHeight=224;
                a.Trail("15183D",3,57,153,52,180,37,200,23,204);
                a.Trail("15183D",3,65,153,70,180,85,200,99,204);
                a.Oval(23,204,5,5,"FFDA84");a.Oval(99,204,5,5,"FFDA84");
                a.Oval(61,97,18,77,"18183C");a.Oval(61,97,12,66,"E3785D",0,"FFF1AB");
                for(int i=0;i<5;i++)a.Oval(61,56+13*i,11,3,"642E60");
                a.Oval(61,125,22,32,"1D1B44");a.Oval(61,126,15,27,"FFAE61",0,"FFFAD4");
                a.Glint(61,128,9,"FFFBE2");
                a.Oval(61,165,17,18,"211C42");a.Oval(61,167,10,11,"FFCA79");a.Oval(59,170,5,5,"FFFDC5");
                a.clipHeight=124;a.xOffset=426;a.Bloom(true);
                a.yOffset=132;a.Bloom(false);
                a.xOffset=555;a.yOffset=4;a.LightGem(true);
                a.yOffset=132;a.LightGem(false);
                a.xOffset=426;a.yOffset=262;
                for(int i=0;i<36;i++){
                    float t=i*Mathf.PI/18;
                    a.Oval(61+52*Mathf.Cos(t),61+52*Mathf.Sin(t),3.3f,3.3f,"FFFFDB");
                }
                a.xOffset=564;a.Glint(61,61,45,"FFFCCA");
                a.xOffset=294;a.yOffset=264;
                a.Oval(61,61,46,46,"96AED9");a.Oval(61,61,34,34,"182247");
                a.yOffset=390;a.Glint(61,61,46,"FFE387");
                a.xOffset=428;a.yOffset=398;
                a.Pill("7083B6",124,51,244,95,46);
                a.Pill("1E284D",124,51,239,90,44);
                return a.Texture("Opal");
            }
        }
    }
}
