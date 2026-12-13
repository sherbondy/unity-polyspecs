using System.IO;
using UnityEditor;
using UnityEngine;
using UnityEngine.XR.Interaction.Toolkit;
using UnityEngine.XR.Interaction.Toolkit.Interactables;
using PolySpecs.XR.Editor;
using Object=UnityEngine.Object;

namespace PolySpecs.Arcade.Editor
{
    public static partial class ArcadeBuilder
    {
        [MenuItem("Tools/PolySpecs/Samples/Tidepool")]
        static void TidepoolMenu()=>Reef();

        static Texture2D ReefTexture(Texture2D source)
        {
            string path=dir+"/"+source.name+".png";
            File.WriteAllBytes(path,source.EncodeToPNG());
            Object.DestroyImmediate(source);
            AssetDatabase.ImportAsset(path,ImportAssetOptions.ForceSynchronousImport);
            var importer=(TextureImporter)AssetImporter.GetAtPath(path);
            importer.textureType=TextureImporterType.Default;
            importer.sRGBTexture=true;importer.alphaIsTransparency=true;
            importer.textureCompression=TextureImporterCompression.Uncompressed;
            importer.npotScale=TextureImporterNPOTScale.None;
            importer.mipmapEnabled=false;
            importer.filterMode=FilterMode.Bilinear;importer.wrapMode=TextureWrapMode.Clamp;
            importer.SaveAndReimport();
            return AssetDatabase.LoadAssetAtPath<Texture2D>(path);
        }
        static Sprite ReefSprite(Texture2D texture,string name,int tile)
        {
            var rect=tile<0?new Rect(0,0,texture.width,texture.height):new Rect((tile%4)*128,(tile/4)*128,128,128);
            var sprite=Sprite.Create(texture,rect,Vector2.one*.5f,rect.width,0,SpriteMeshType.FullRect);
            sprite.name=name;
            AssetDatabase.CreateAsset(sprite,dir+"/"+name+".asset");
            return sprite;
        }
        /// <summary>Create a hand-directed 2D swimming game with trigger pickups, fins, lives and a countdown.</summary>
        public static string Reef()
        {
            var root=StartScene("Tidepool");
            var volume=root.GetComponent<PolyVolume>();
            volume.centimetersPerUnit=22;volume.offset=new Vector3(0,0,.037f);
            XrSetup.AddRig();
            var manager=Object.FindFirstObjectByType<XRInteractionManager>();
            foreach(var h in manager.GetComponentsInChildren<PolySpecs.XR.SpecsInteractor>())
            {h.directRadius=.086f;h.pokeRadius=.02f;}
            var swimmers=ReefTexture(SpriteArt.Atlas());
            var sea=ReefTexture(SpriteArt.Lagoon());
            string[] names={"Stroke","Stroke Up","Stroke Down","Jelly","Pearl","Heart","Bubble","Glint","Ripple","Kelp","Dulse","Coral"};
            var atlas=new Sprite[names.Length];
            for(int i=0;i<names.Length;i++)atlas[i]=ReefSprite(swimmers,names[i],i);
            var water=ReefSprite(sea,"Water",-1);
            SpriteRenderer Tile(Transform group,string name,int tile,float x,float y,float z,float size,int order)
            {
                var t=Group(name,group,x,y,z);
                var face=t.gameObject.AddComponent<SpriteRenderer>();
                face.sprite=tile<0?water:atlas[tile];
                face.sortingOrder=order;t.localScale=Vector3.one*size;
                return face;
            }
            Tile(root,"Water",-1,0,0,.045f,1.22f,2);
            var reef=Group("Plants",root);
            for(int side=-1;side<=1;side+=2){
                for(int i=0;i<4;i++){
                    var leaf=Tile(reef,"Frond",9+(i==3?2:(i+side+1)%2),
                        side*(.526f-.047f*i),-.276f-i*.016f,.025f,.217f-.02f*i,3+i);
                    leaf.flipX=side>0;leaf.transform.localRotation=Quaternion.Euler(0,0,side*(13-i*7));
                }
            }
            var swimmer=Group("Ripple",root,0,.019f,0);
            var fish=swimmer.gameObject.AddComponent<Rigidbody2D>();
            fish.gravityScale=0;fish.freezeRotation=true;
            var collision=swimmer.gameObject.AddComponent<CircleCollider2D>();
            collision.radius=.034f;
            var game=swimmer.gameObject.AddComponent<Tidepool>();
            game.fish=fish;
            game.portrait=Tile(swimmer,"Fish",0,0,0,-.035f,.16f,15);
            game.strokes=new[]{atlas[0],atlas[1],atlas[0],atlas[2]};
            game.marker=Tile(root,"Course",8,0,0,-.015f,.085f,9);
            game.marker.enabled=false;
            Vector2[] points={new Vector2(-.423f,.233f),new Vector2(0,.285f),new Vector2(.425f,.236f),
                new Vector2(.388f,-.172f),new Vector2(0,-.263f),new Vector2(-.39f,-.172f)};
            game.pearls=new Collider2D[points.Length];
            for(int i=0;i<points.Length;i++)
            {
                var r=Tile(root,"Pearl "+(i+1),4,points[i].x,points[i].y,0,.098f,8);
                var zone=r.gameObject.AddComponent<CircleCollider2D>();zone.radius=.34f;zone.isTrigger=true;
                game.pearls[i]=zone;
            }
            game.jellies=new Collider2D[2];
            for(int i=0;i<game.jellies.Length;i++)
            {
                var r=Tile(root,"Jelly "+(i+1),3,i==0?-.158f:.158f,0,-.006f,.121f,10);
                var zone=r.gameObject.AddComponent<CircleCollider2D>();zone.radius=.31f;zone.isTrigger=true;
                game.jellies[i]=zone;
            }
            game.bubbles=new Transform[14];
            var current=Group("Current",root);
            for(int i=0;i<game.bubbles.Length;i++)
                game.bubbles[i]=Tile(current,"Bubble "+i,6,.51f*Mathf.Sin(17.42f*i),Mathf.Repeat(i*.193f,.68f)-.34f,.018f,.014f+.007f*(i%5),7).transform;
            game.sparkles=new Transform[8];
            for(int i=0;i<game.sparkles.Length;i++){
                var glint=Tile(root,"Shimmer "+i,7,0,0,0,.04f,16);
                game.sparkles[i]=glint.transform;glint.gameObject.SetActive(false);
            }
            var ui=Group("Dive log",root);
            Label(ui,"Title","T I D E P O O L","C6FFF1",0,.551f,0,.067f);
            game.hearts=new GameObject[3];
            for(int i=0;i<3;i++)game.hearts[i]=Tile(ui,"Life "+(i+1),5,-.527f+.064f*i,.47f,-.014f,.066f,22).gameObject;
            Tile(ui,"Score pearl",4,-.085f,.45f,-.01f,.058f,21);
            game.counter=Label(ui,"Collected","0 / 6",Gold,.025f,.45f,-.02f,.051f);
            game.clock=Label(ui,"Time","45 s",White,.472f,.47f,-.02f,.05f);
            game.hint=Label(ui,"Hint","Tap or pinch to swim",White,0,-.468f,0,.038f);
            XRSimpleInteractable Control(float x,string name,string hex,out TextMesh caption)
            {
                var t=Group(name,ui,x,-.468f,-.02f);
                var col=t.gameObject.AddComponent<BoxCollider>();col.size=new Vector3(.211f,.112f,.022f);
                var control=t.gameObject.AddComponent<XRSimpleInteractable>();control.interactionManager=manager;
                caption=Label(t,"Label",name,hex,0,0,-.013f,.046f);
                Box(t,"Underline",hex,0,-.047f,0,.175f,.006f,.005f);
                return FocusButton(control,caption,hex);
            }
            game.pauseButton=Control(-.46f,"Pause",Mint,out game.pauseLabel);
            game.resetButton=Control(.46f,"Reset",Gold,out _);
            game.speaker=Sound(swimmer);
            game.click=Effect("Click",375,.11f);
            game.find=Effect("Pearl",620,.21f,2);game.sting=Effect("Sting",158,.24f);
            game.complete=Effect("Finish",565,.58f,5);
            Selection.activeGameObject=root.gameObject;
            return Save("Tidepool");
        }
    }
}
