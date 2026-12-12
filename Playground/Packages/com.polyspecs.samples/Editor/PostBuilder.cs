using System.Collections.Generic;
using System.IO;
using PolySpecs.XR;
using PolySpecs.XR.Editor;
using UnityEditor;
using UnityEditor.Events;
using UnityEngine;
using UnityEngine.UI;

namespace PolySpecs.Arcade.Editor
{
    public static partial class ArcadeBuilder
    {
        const string PostRed="FF704F",PostCream="FFF4D0",Marine="0E5AA6",Day="72F8DF",Twilight="4878F1";
        [MenuItem("Tools/PolySpecs/Samples/Cloud Post")]
        static void PostMenu()=>Post();

        static RectTransform Rect(Transform parent,string name,float x,float y,float width,float height)
        {
            var t=new GameObject(name,typeof(RectTransform)).GetComponent<RectTransform>();
            t.SetParent(parent,false);t.sizeDelta=new Vector2(width,height);t.anchoredPosition=new Vector2(x,y);
            return t;
        }
        static Sprite RoundPanel()
        {
            string path=dir+"/Soft corners.png";
            var texture=new Texture2D(64,64,TextureFormat.RGBA32,false);
            for(int y=0;y<64;y++)for(int x=0;x<64;x++){
                var p=new Vector2(Mathf.Max(0,Mathf.Abs(x-31.5f)-12),Mathf.Max(0,Mathf.Abs(y-31.5f)-12));
                texture.SetPixel(x,y,new Color(1,1,1,Mathf.Clamp01(19.5f-p.magnitude)));
            }
            texture.Apply();
            File.WriteAllBytes(path,texture.EncodeToPNG());UnityEngine.Object.DestroyImmediate(texture);
            AssetDatabase.ImportAsset(path,ImportAssetOptions.ForceSynchronousImport);
            var importer=(TextureImporter)AssetImporter.GetAtPath(path);
            importer.textureType=TextureImporterType.Sprite;importer.spriteImportMode=SpriteImportMode.Single;
            importer.spritePixelsPerUnit=100;importer.spriteBorder=new Vector4(21,21,21,21);
            importer.alphaIsTransparency=true;importer.mipmapEnabled=false;importer.textureCompression=TextureImporterCompression.Uncompressed;
            importer.SaveAndReimport();
            return AssetDatabase.LoadAssetAtPath<Sprite>(path);
        }
        static Image Tile(Transform p,string name,string tint,float x,float y,float w,float h,Sprite sprite=null,bool ray=true)
        {
            var image=Rect(p,name,x,y,w,h).gameObject.AddComponent<Image>();
            image.color=C(tint);image.raycastTarget=ray;
            if(sprite){image.sprite=sprite;image.type=Image.Type.Sliced;}
            return image;
        }
        static Text Caption(Transform p,string name,string caption,float x,float y,float w,float h,int size,string tint=PostCream,
            TextAnchor anchor=TextAnchor.MiddleCenter)
        {
            var text=Rect(p,name,x,y,w,h).gameObject.AddComponent<Text>();
            text.font=Resources.GetBuiltinResource<Font>("LegacyRuntime.ttf");
            text.color=C(tint);text.fontSize=size;text.alignment=anchor;text.raycastTarget=false;
            text.horizontalOverflow=HorizontalWrapMode.Overflow;text.verticalOverflow=VerticalWrapMode.Overflow;
            text.text=caption;return text;
        }
        static void Style(Selectable target,Graphic graphic)
        {
            target.targetGraphic=graphic;
            var palette=target.colors;
            palette.highlightedColor=new Color(1.25f,1.25f,1.25f,1);
            palette.selectedColor=Color.white;palette.pressedColor=new Color(.74f,.8f,.9f,1);
            palette.disabledColor=new Color(.63f,.65f,.78f,1);palette.fadeDuration=.055f;
            target.colors=palette;
            CanvasFeedback(target);
        }
        static void CanvasFeedback(Selectable target)
        {
            var rect=(RectTransform)target.transform;
            float w=rect.rect.width,h=rect.rect.height;
            var fx=target.gameObject.AddComponent<SpecsUIFeedback>();
            fx.target=target;
            var mount=fx.outline=Rect(rect,"Interaction frame",0,0,w,h);
            fx.accents=new Graphic[]{
                Tile(mount,"Left edge",PostCream,6-w*.5f,0,7,h*.67f,null,false),
                Tile(mount,"Right edge",PostCream,w*.5f-6,0,7,h*.67f,null,false),
                Tile(mount,"Top edge",PostCream,0,h*.5f-6,w-38,5,null,false),
                Tile(mount,"Bottom edge",PostCream,0,6-h*.5f,w-38,5,null,false)
            };
            mount.gameObject.SetActive(false);
        }
        static void Blimp(CloudPost game,Transform parent)
        {
            var ship=game.ship=Group("Swift 04",parent,0,.27f,0);
            // Revolve stitched fabric around the long axis. Every band has two
            // shallow folds and a thin contrasting seam along its trailing edge.
            const int lobes=12,steps=18,facets=5;
            var mesh=new Mesh{name="Envelope"};
            var vertices=new List<Vector3>();
            var triangles=new List<int>[] {new List<int>(),new List<int>(),new List<int>()};
            for(int l=0;l<lobes;l++)
            {
                int start=vertices.Count;
                for(int i=0;i<=steps;i++)for(int j=0;j<=facets;j++)
                {
                    float a=(l+(float)j/facets)*2*Mathf.PI/lobes;
                    float b=(i/(float)steps-.5f)*Mathf.PI;
                    float r=Mathf.Cos(b)*(1+.044f*Mathf.Sin(j*Mathf.PI/facets));
                    vertices.Add(new Vector3(.348f*Mathf.Sin(b),.143f*Mathf.Sin(a)*r,.15f*Mathf.Cos(a)*r));
                    if(i==steps||j==facets)continue;
                    int t=start+i*(facets+1)+j,k=t+facets+1;
                    int m=i==4||i==14?2:l%2;
                    triangles[m].AddRange(new[]{t,k,t+1,k,k+1,t+1});
                }
            }
            mesh.SetVertices(vertices);mesh.subMeshCount=3;
            for(int i=0;i<3;i++)mesh.SetTriangles(triangles[i],i);
            mesh.RecalculateNormals();mesh.RecalculateBounds();
            AssetDatabase.CreateAsset(mesh,dir+"/Airship.asset");
            var envelope=Group("Stitched envelope",ship);
            envelope.gameObject.AddComponent<MeshFilter>().sharedMesh=mesh;
            envelope.gameObject.AddComponent<MeshRenderer>().sharedMaterials=new[]{Paint(PostRed,true),Paint(PostCream,true),Paint(Gold,true)};
            for(int side=-1;side<=1;side+=2)
            {
                var wing=Box(ship,"Rudder",Twilight,-.306f,side*.068f,0,.107f,.092f,.028f,true);
                wing.localEulerAngles=new Vector3(0,0,-side*23);
                var mark=Box(wing,"Mail stripe",PostCream,.16f,0,-.518f,.15f,1,.05f);
                var fin=Box(ship,"Lift plane",Marine,-.29f,0,side*.10f,.133f,.014f,.134f,true);
                fin.localEulerAngles=new Vector3(0,side*29,0);
                var strut=Box(ship,"Support",Gold,.031f+side*.085f,-.143f,0,.008f,.115f,.009f);
                strut.localEulerAngles=new Vector3(0,0,-side*22);
            }
            Disc(ship,"Emblem",Marine,.067f,0,-.148f,.121f,.018f);
            Disc(ship,"Postmark",PostCream,.067f,0,-.159f,.099f,.011f);
            Box(ship,"Envelope",PostRed,.067f,0,-.166f,.068f,.043f,.004f);
            for(int i=-1;i<=1;i+=2)
            {
                var line=Box(ship,"Fold",PostCream,.067f+i*.015f,.007f,-.169f,.04f,.006f,.002f);
                line.localEulerAngles=new Vector3(0,0,i*31);
            }
            game.propeller=Group("Propeller",ship,-.386f);
            Orb(game.propeller,"Hub",Gold,0,0,0,.032f);
            for(int i=0;i<3;i++)
            {
                var blade=Group("Rotor",game.propeller);blade.localEulerAngles=new Vector3(120*i,0,0);
                Orb(blade,"Blade",PostCream,0,.039f,0,.02f,true).localScale=new Vector3(.014f,.072f,.018f);
            }
            var cabin=game.parcel=Group("Gondola",ship,.028f,-.172f);
            Box(cabin,"Cabin",Twilight,0,-.024f,0,.216f,.066f,.094f,true);
            Box(cabin,"Collar",Marine,0,.016f,0,.238f,.016f,.113f);
            game.lampsOn=Group("Navigation lamps",cabin).gameObject;
            for(int i=-1;i<=1;i++){
                Disc(cabin,"Window",PostCream,.062f*i,-.022f,-.047f,.037f,.005f);
                Disc(cabin,"Porthole",Ink,.062f*i,-.022f,-.05f,.029f,.005f);
                Disc(game.lampsOn.transform,"Lantern",Gold,.062f*i,-.022f,-.055f,.029f,.01f);
            }
            Orb(game.lampsOn.transform,"Beacon",Gold,.113f,.016f,0,.029f);
            Orb(ship,"Bow",Gold,.348f,0,0,.032f,true);
            game.clouds=Group("Cloud banks",parent,0,.28f,.17f);
            for(int i=0;i<4;i++){
                float x=(i%2==0?1:-1)*(i<2?.486f:.383f);
                float y=new float[]{.103f,-.092f,-.13f,.151f}[i];
                var cloud=Group("Cloud "+(i+1),game.clouds,x,y);
                for(int j=-1;j<=1;j++)Orb(cloud,"Puff","D4EFFF",j*.039f,j==0?.014f:0,0,j==0?.081f:.065f,true);
                cloud.localScale=Vector3.one*(i<2?1:.65f);
            }
        }
        /// <summary>Build the Cloud Post airship dispatch puzzle and its spatial Unity UI.</summary>
        public static string Post()
        {
            var root=StartScene("Cloud Post");
            var volume=root.GetComponent<PolyVolume>();volume.centimetersPerUnit=22;volume.offset=new Vector3(0,0,.053f);
            var game=root.gameObject.AddComponent<CloudPost>();
            game.ink=C(Ink);game.coral=C(PostRed);game.pearl=C(PostCream);game.sea=C(Day);game.amber=C(Gold);
            game.speaker=Sound(root);
            game.selectTone=Effect("Lever",578,.08f);game.wrongTone=Effect("Clack",124,.16f);
            game.departure=Effect("Departure",347,.44f,3);game.fanfare=Effect("Stamp",489,.49f,4);
            Blimp(game,root);
            var panel=Rect(root,"Waybill",0,0,1200,1240);
            var canvas=panel.gameObject.AddComponent<Canvas>();canvas.renderMode=RenderMode.WorldSpace;
            canvas.worldCamera=Camera.main;
            panel.localScale=Vector3.one*.001f;panel.sizeDelta=new Vector2(1200,1240);
            panel.localPosition=new Vector3(0,0,-.012f);
            XrSetup.PrepareCanvas(canvas);
            foreach(var hand in UnityEngine.Object.FindObjectsByType<SpecsInteractor>(FindObjectsSortMode.None))
            {
                hand.directRadius=.09f;hand.pokeRadius=.02f;
            }
            var round=RoundPanel();
            game.title=Caption(panel,"Name","C L O U D   P O S T",-210,553,740,90,51,PostCream,TextAnchor.MiddleLeft);
            game.indicator=Caption(panel,"Delivered","0 / 4",511,553,152,80,43);
            game.stamps=new Image[4];
            for(int i=0;i<4;i++){
                var stamp=game.stamps[i]=Tile(panel,"Postage "+(i+1),PostCream,237+i*45,553,30,30,null,false);
                stamp.transform.localEulerAngles=new Vector3(0,0,45);
            }
            Tile(panel,"Waybill rule",PostCream,0,1,1146,3,null,false);
            game.request=Caption(panel,"Waybill","Dune   /   Level 6   /   Lamps on",0,-60,1160,81,48,PostCream);
            var route=Tile(panel,"Route",Twilight,-338,-181,471,105,round);
            var dropdown=game.route=route.gameObject.AddComponent<Dropdown>();Style(dropdown,route);
            dropdown.captionText=Caption(route.transform,"Destination","Cove",-24,0,336,88,48);
            Caption(route.transform,"Open","+",175,0,74,80,51);
            var list=Tile(route.transform,"Template",Marine,0,-210,471,315,null,false);
            var content=Rect(list.transform,"Content",0,0,471,105);
            content.anchorMin=content.anchorMax=content.pivot=new Vector2(.5f,1);
            content.anchoredPosition=Vector2.zero;
            var item=Tile(content,"Item",Twilight,0,0,471,105,null);
            var row=item.gameObject.AddComponent<Toggle>();Style(row,item);
            row.graphic=Tile(item.transform,"Selected",Day,-201,0,15,48,null,false);
            dropdown.itemText=Caption(item.transform,"Route name","Cove",0,0,390,90,45);
            dropdown.template=list.rectTransform;dropdown.ClearOptions();dropdown.AddOptions(new List<string>(game.names));
            list.gameObject.SetActive(false);
            var listCanvas=list.gameObject.AddComponent<Canvas>();
            listCanvas.worldCamera=canvas.worldCamera;
            list.gameObject.AddComponent<SpecsCanvas>();
            var lamps=Tile(panel,"Lighting",Marine,259,-181,624,105,round);
            game.lights=lamps.gameObject.AddComponent<Toggle>();Style(game.lights,lamps);
            Tile(lamps.transform,"Lamp ring",PostCream,-234,0,57,57,null,false);
            Tile(lamps.transform,"Lamp slot",Ink,-234,0,48,48,null,false);
            game.lights.graphic=Tile(lamps.transform,"Indicator",Gold,-234,0,36,36,null,false);
            game.lights.isOn=false;
            game.lamps=Caption(lamps.transform,"Lamps","Lamps off",31,0,432,85,48);
            game.number=Caption(panel,"Altitude","Level  2",-429,-334,320,93,47,PostCream,TextAnchor.MiddleLeft);
            var track=Tile(panel,"Altitude control","1A457B",162,-333,819,88,round);
            var rail=Rect(track.transform,"Track",0,0,720,15);
            Tile(rail,"Trough",Twilight,0,0,720,15,null,false);
            var fill=Tile(rail,"Fill",Day,0,0,720,15,null,false);
            fill.rectTransform.sizeDelta=Vector2.zero;
            var knob=Tile(rail,"Thumb",PostCream,0,0,65,65,round);
            var slider=game.level=track.gameObject.AddComponent<Slider>();
            slider.direction=Slider.Direction.LeftToRight;slider.minValue=1;slider.maxValue=9;slider.wholeNumbers=true;
            slider.fillRect=fill.rectTransform;slider.handleRect=knob.rectTransform;slider.value=2;
            Style(slider,knob);
            game.status=Caption(panel,"Feedback","Match the waybill",-260,-508,660,122,47,PostCream,TextAnchor.MiddleLeft);
            var button=Tile(panel,"Dispatch",PostRed,343,-506,458,118,round);
            game.send=button.gameObject.AddComponent<Button>();Style(game.send,button);
            game.sendText=Caption(button.transform,"Action","Dispatch",0,0,408,99,52);
            UnityEventTools.AddPersistentListener(game.send.onClick,game.Dispatch);
            Canvas.ForceUpdateCanvases();Selection.activeGameObject=root.gameObject;
            return Save("Cloud Post");
        }
    }
}
