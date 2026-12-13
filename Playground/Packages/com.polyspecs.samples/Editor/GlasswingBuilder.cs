using UnityEditor;
using UnityEngine;
using Object=UnityEngine.Object;

namespace PolySpecs.Arcade.Editor
{
    public static partial class ArcadeBuilder
    {
        [MenuItem("Tools/PolySpecs/Samples/Glasswing")]
        static void GlasswingMenu()=>WingGarden();

        /// <summary>Build the orthographic two-contact Glasswing game. Both the left and right sides support independent tracked input.</summary>
        public static string WingGarden()
        {
            var root=StartScene("Glasswing");
            Object.DestroyImmediate(root.GetComponent<PolyVolume>());
            var camera=Camera.main;
            camera.transform.position=Vector3.back*6;
            camera.orthographic=true;camera.orthographicSize=3;camera.aspect=1.6f;
            camera.backgroundColor=C("101330");
            var screen=camera.gameObject.AddComponent<PolyScreen>();
            screen.widthMeters=.46f;screen.distanceMeters=.56f;
            var game=root.gameObject.AddComponent<Glasswing>();
            game.view=camera;
            var paper=ReefTexture(SpriteArt.Nocturne());
            var atlas=ReefTexture(SpriteArt.GlassAtlas());
            Sprite Cut(string name,float x,float y,float w,float h,float units,bool wing=false)
            {
                var texture=name=="Valley"?paper:atlas;
                var sprite=Sprite.Create(texture,new Rect(x,y,w,h),new Vector2(wing?0:.5f,.5f),
                    w/units,0,SpriteMeshType.FullRect);
                sprite.name=name;
                AssetDatabase.CreateAsset(sprite,dir+"/"+name+".asset");
                return sprite;
            }
            Transform Place(Transform parent,string name,Sprite sprite,float x,float y,float z,int order)
            {
                var node=Group(name,parent,x,y,z);
                var image=node.gameObject.AddComponent<SpriteRenderer>();
                image.sprite=sprite;image.sortingOrder=order;
                return node;
            }
            Place(root,"Evening",Cut("Valley",0,0,960,600,9.6f),0,0,.12f,-10);
            game.leftTargets=new[]{new Vector2(-3.12f,.88f),new Vector2(-1.55f,-.89f),new Vector2(-2.22f,1.06f),
                new Vector2(-3.39f,-.81f),new Vector2(-1.52f,.73f)};
            game.rightTargets=new[]{new Vector2(3.04f,.78f),new Vector2(2.37f,1.06f),new Vector2(3.24f,-.68f),
                new Vector2(1.56f,-.31f),new Vector2(1.47f,.69f)};
            var center=game.butterfly=Group("Glasswing",root,0,.08f,-.1f);
            game.body=Place(center,"Thorax",Cut("Body",294,4,122,222,.94f),0,0,-.08f,8);
            game.wings=new Transform[2];game.tips=new Transform[2];game.flowers=new Transform[2];game.rings=new GameObject[2];
            game.guides=new Transform[8];game.lit=new GameObject[5];game.pollen=new Transform[16];
            var ring=Cut("Pollinated",426,262,122,122,1.17f);
            var speck=Cut("Firefly",564,262,122,122,.136f);
            var dot=Cut("Waypoint",294,264,122,122,.23f);
            var badge=Cut("Star",294,390,122,119,.2f);
            var mint=Cut("Mint",4,0,282,240,2.16f,true);
            var coral=Cut("Coral",4,256,282,240,2.16f,true);
            for(int i=0;i<2;i++){
                int sign=i==0?-1:1;
                var wing=game.wings[i]=Place(center,"Wing "+i,i==0?mint:coral,0,0,0,4);
                wing.localScale=new Vector3(sign,1,1);
                var flower=Cut("Bloom "+i,426,4+128*i,122,122,1.17f);
                var jewel=Cut("Halo "+i,555,4+128*i,122,122,.68f);
                var spot=i==0?game.leftTargets[0]:game.rightTargets[0];
                game.tips[i]=Place(root,"Light "+i,jewel,sign*1.62f,.08f,-.22f,11);
                var bloom=game.flowers[i]=Place(root,"Bloom "+i,flower,spot.x,spot.y,-.03f,6);
                game.rings[i]=Place(bloom,"Aura",ring,0,0,-.03f,10).gameObject;
                game.rings[i].SetActive(false);
                for(int k=0;k<4;k++){
                    Vector2 p=Vector2.Lerp(game.tips[i].localPosition,spot,.25f+.137f*k);
                    game.guides[4*i+k]=Place(root,"Path "+i+" "+k,speck,p.x,p.y,-.18f,9);
                }
            }
            for(int i=0;i<5;i++){
                var token=Place(root,"Stage "+i,dot,(i-2)*.35f,2.46f,-.09f,6);
                game.lit[i]=Place(token,"Star",badge,0,0,-.03f,9).gameObject;
                game.lit[i].SetActive(false);
            }
            for(int i=0;i<16;i++){
                var star=game.pollen[i]=Place(root,"Pollen "+i,speck,0,0,-.28f,14);
                star.gameObject.SetActive(false);
            }
            game.stars=new Transform[12];
            var random=new System.Random(466);
            for(int i=0;i<12;i++){
                float x=random.Next(-359,358)*.01f,y=random.Next(-177,199)*.01f;
                game.stars[i]=Place(root,"Twinkle "+i,speck,x,y,0,2);
            }
            Label(root,"Title","GLASSWING","FAFFD9",-3.35f,2.46f,-.3f,.35f);
            game.instruction=Label(root,"Guide","Drag each wing light to its flower","F8FCFF",0,-2.47f,-.34f,.255f);
            game.restart=Group("Restart",root,3.8f,2.46f,-.1f);
            Place(game.restart,"Keycap",Cut("Keycap",428,398,248,102,1.41f),0,0,0,-1);
            game.resetLabel=Label(game.restart,"Action","Reset","E6F6FF",0,0,-.25f,.26f);
            game.resetLabel.GetComponent<Renderer>().sortingOrder=18;
            return Save("Glasswing");
        }
    }
}
