using UnityEngine;

namespace PolySpecs.Arcade.Editor
{
    public static partial class ArcadeBuilder
    {
        const string FieldNight="12263E", FieldPaper="FFF1CF",FieldGold="FFCF55",
            FieldPine="16484D",FieldDusk="DC785E",FieldTeal="429D8C",FieldAqua="8BE5BB",
            FieldPink="FF997D",FieldLilac="AB87E1",FieldPurple="675290";

        static void Forest(PondArt art)
        {
            // The viewfinder looks along +Z. A small stage of overlapping
            // silhouettes sits behind three independently animated birds.
            art.Stack(0,0,9,21,1,.01f,4,(-6,1,"FFC883"),(1,1,"FFC883"),
                (1.9f,1,"FFBE81"),(2.61f,1,"FFA479"),(5,1,FieldPink));
            art.Ball(2.1f,1.84f,8,2.38f,2.38f,.24f,"FFE396",null,24);
            for(int i=0;i<6;i++){
                float x=-6.2f+2.72f*i,y=2.26f+.41f*Mathf.Cos(i*2);
                art.Ball(x,y,7.5f,1.51f,.12f,.18f,FieldPaper,null,8);
                art.Ball(x+.52f,y-.23f,7.5f,.81f,.083f,.12f,FieldPaper,null,8);
            }
            for(int i=0;i<10;i++){
                float x=-8.8f+i*2.04f,y=1.15f+.8f*Mathf.Cos(i*2.25f);
                art.Stack(x,y,6.6f,5,.36f,1,6,(-2.85f,1,"B96472"),(-.46f,.22f,"B96472"),
                    (0,.03f,"FFDEA4"));
                art.Ball(x,y-2.14f,6,5.1f,3.44f,.6f,"915675",null,12);
            }
            void Pine(float x,float y,float z,float size,string ink)
            {
                art.Stack(x,y,z,.78f*size,.24f,1,6,(-size,1,ink),(-.68f*size,.56f,ink),
                    (-.68f*size,.85f,ink),(-.39f*size,.35f,ink),(-.39f*size,.59f,ink),(0,.02f,ink));
            }
            for(int i=0;i<19;i++){
                float x=-8.1f+i*.92f,y=.16f+Mathf.Sin(3.7f*i)*.74f;
                Pine(x,y,4.6f,3.7f,FieldPurple);
                Pine(x+.25f,y-.89f,3.9f,4.1f,"305567");
            }
            for(int side=-1;side<=1;side+=2){
                Pine(5.94f*side,2.9f,3.5f,5.57f,FieldPine);
                Pine(5.4f*side,1.84f,2.8f,4.25f,"226466");
            }
            for(int i=0;i<15;i++){
                float x=-7+i,y=-2.41f+.4f*Mathf.Cos(i*1.5f);
                art.Ball(x,y,2,2.65f,2.32f,1,FieldTeal,"267172",9);
                art.Ball(x+.45f,y-.64f,1.23f,2.74f,2.11f,.3f,FieldPine,null,9);
            }
        }

        static void Perch(PondArt art,float x,float y)
        {
            float top=y-1.07f;
            art.Stack(x,top,.16f,1.31f,1.24f,1,12,(-4,1.23f,FieldNight),(-.78f,.9f,FieldNight),
                (-.16f,.95f,"593951"),(-.11f,1.02f,"593951"),(0,1,"C86A58"));
            for(int i=-1;i<=1;i+=2){
                art.Ball(x+i*.75f,top-.47f,-.28f,.79f,.38f,.42f,FieldAqua,FieldTeal,8);
                art.Ball(x+i*1.09f,top-.91f,-.38f,.92f,.44f,.39f,FieldTeal,FieldPine,8);
                art.Ball(x+i*1.31f,top-.59f,-.39f,.32f,.36f,.33f,FieldPink,FieldDusk,8);
                art.Ball(x+i*1.1f,top-.44f,-.38f,.21f,.23f,.22f,FieldGold,null,7);
                art.Ball(x+i*.26f,top+.07f,-.39f,.38f,.21f,.54f,FieldGold,FieldDusk,9);
            }
        }
        static Transform Bird(Transform stage,string name,int index,float x,float y)
        {
            var art=new PondArt();
            bool owl=index==2,finch=index==1;
            string crown=owl?FieldPurple:finch?"D96B3C":FieldNight;
            string cheek=owl?FieldLilac:finch?FieldGold:FieldPaper;
            string plumage=owl?"77589D":finch?"FFB82F":"21425A";
            art.Ball(0,-.32f,0,1.69f,1.63f,1.28f,plumage,crown,16);
            art.Ball(0,-.41f,-.43f,1.23f,1.24f,.61f,finch?FieldGold:FieldPaper,null,12);
            art.Ball(0,.32f,0,1.7f,1.53f,1.37f,finch?FieldGold:crown,plumage,16);
            for(int s=-1;s<=1;s+=2){
                art.Ball(s*.78f,-.32f,-.06f,.46f,1.06f,.67f,finch?FieldNight:plumage,crown,12);
                if(owl)art.Stack(s*.59f,.77f,0,.48f,.66f,1,8,(-.28f,1,crown),(.45f,.04f,crown));
                art.Ball(s*.316f,.265f,-.466f,owl?.93f:.84f,.94f,.41f,cheek,null,12);
                if(owl)art.Ball(s*.337f,.30f,-.633f,.585f,.625f,.18f,FieldGold,null,12);
                art.Ball(s*.337f,.317f,-.725f,owl?.39f:.22f,owl?.425f:.30f,.168f,"091629",null,12);
                art.Ball(s*.337f-.032f,.38f,-.812f,.083f,.09f,.062f,"FFFFFF",null,8);
                if(!owl)art.Ball(s*.50f,.06f,-.707f,.183f,.086f,.082f,FieldPink,null,8);
                if(owl)for(int j=0;j<2;j++)art.Ball(s*(.158f+.077f*j),-.59f+.20f*j,-.735f,.16f,.103f,.075f,FieldLilac,null,8);
            }
            if(finch){
                art.Ball(-.09f,.868f,-.162f,1.13f,.526f,1,FieldNight,null,12);
                art.Ball(-.51f,1.015f,0,.63f,.23f,.43f,FieldNight,null,10);
            }
            art.Stack(0,.069f,-.735f,owl?.36f:finch?.458f:.61f,.64f,1,8,
                (owl?-.28f:-.238f,.13f,FieldDusk),(-.051f,1,FieldDusk),
                (.043f,1,owl?FieldGold:"F25E31"),(finch?.145f:.238f,.41f,finch?"F25E31":FieldGold));
            return art.Finish(name,Group(name+" perch",stage,x,y));
        }
        static void Aviary(Transform root,FieldNotes game)
        {
            var stage=Group("Sunrise",root);
            var landscape=new PondArt();
            Forest(landscape);
            var names=new[]{"Puffin","Finch","Owl"};
            var heights=new[]{.05f,.69f,-.11f};
            game.birds=new Transform[3];
            for(int i=0;i<3;i++){
                float x=(i-1)*3.61f,y=heights[i];
                Perch(landscape,x,y);
                game.birds[i]=Bird(stage,names[i],i,x,y);
            }
            for(int i=0;i<18;i++){
                float x=-7+i*.82f,y=-3.7f+.5f*Mathf.Sin(i*1.8f);
                landscape.Ball(x,y,-1.2f,2.35f,1.73f,.47f,FieldPine,null,9);
                landscape.Ball(x+.2f,y+.59f,-1.61f,.59f,.31f,.3f,FieldTeal,null,9);
            }
            landscape.Finish("Forest",stage);
            foreach(var t in stage.GetComponentsInChildren<Transform>())t.gameObject.layer=28;
        }
    }
}
