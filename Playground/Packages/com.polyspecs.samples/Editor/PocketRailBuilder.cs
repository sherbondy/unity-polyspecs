using UnityEditor;
using UnityEngine;
using UnityEngine.UI;
using PolySpecs.XR;
using PolySpecs.XR.Editor;

namespace PolySpecs.Arcade.Editor
{
    public static partial class ArcadeBuilder
    {
        [MenuItem("Tools/PolySpecs/Samples/Pocket Rail")]
        static void RailMenu()=>Rail();

        static AnimationClip RailClip(bool up)
        {
            var clip=new AnimationClip{name=up?"Sun":"Moon",frameRate=60};
            var rise=new AnimationCurve();
            var slope=new AnimationCurve();
            for(int i=0;i<=80;i++){
                float t=i/80f;
                rise.AddKey(t,RailY(t,up));
                float riseOverCar=RailY(t+.04f,up)-RailY(t-.04f,up);
                slope.AddKey(t,Mathf.Atan2(riseOverCar,.08f*1.096f)*Mathf.Rad2Deg);
            }
            for(int k=0;k<rise.length;k++){rise.SmoothTangents(k,0);slope.SmoothTangents(k,0);}
            void Channel(string field,AnimationCurve curve)=>AnimationUtility.SetEditorCurve(clip,
                EditorCurveBinding.FloatCurve("",typeof(Transform),"m_LocalPosition."+field),curve);
            Channel("x",AnimationCurve.Linear(0,RailX(0),1,RailX(1)));
            Channel("y",rise);
            AnimationUtility.SetEditorCurve(clip,EditorCurveBinding.FloatCurve("",typeof(Transform),"localEulerAnglesRaw.z"),slope);
            AssetDatabase.CreateAsset(clip,dir+"/"+clip.name+".anim");
            return clip;
        }
        static void RailCar(Transform root,PocketRail game)
        {
            var carriage=Group("Locomotive",root,RailX(.128f),RailY(.128f,true),-.055f);
            carriage.localEulerAngles=new Vector3(0,0,39);
            game.train=carriage.gameObject.AddComponent<Animator>();
            game.sunLine=RailClip(true);game.moonLine=RailClip(false);
            var engine=game.lantern=Group("Engine",carriage);
            var art=new CutPaper();
            art.Round(RailNight,0,.035f,.152f,.062f,.016f,0);
            art.Round(RailOrange,.017f,.043f,.10f,.038f,.01f,-.003f);
            art.Round(RailCream,-.029f,.057f,.073f,.067f,.007f,-.005f);
            art.Round(RailNight,-.029f,.066f,.054f,.029f,.005f,-.008f);
            art.Stroke(RailCream,-.03f,.05f,-.03f,.08f,.005f,-.01f);
            art.Round(RailOrange,-.03f,.092f,.087f,.014f,.006f,-.012f);
            art.Round(RailSun,.041f,.074f,.023f,.034f,.006f,-.004f);
            art.Round(RailNight,.041f,.09f,.034f,.012f,.004f,-.007f);
            art.Round(RailSun,0,.016f,.153f,.013f,.006f,-.009f);
            art.Disk(RailCream,.069f,.048f,.013f,-.005f);
            art.Disk(RailBlue,-.005f,.117f,.012f,.006f);
            art.Disk(RailCream,-.045f,.135f,.016f,.008f);
            art.Disk(RailBlue,-.092f,.142f,.009f,.009f);
            art.Finish("Copper engine",engine);
            game.wheels=new Transform[3];
            for(int i=0;i<3;i++){
                var wheel=new CutPaper();
                wheel.Disk(RailNight,0,0,.0205f,-.012f);
                wheel.Disk(RailOrange,0,0,.0155f,-.014f);
                wheel.Stroke(RailCream,0,-.011f,0,.011f,.003f,-.016f);
                wheel.Stroke(RailCream,-.011f,0,.011f,0,.003f,-.016f);
                wheel.Disk(RailSun,0,0,.0055f,-.018f);
                var t=game.wheels[i]=wheel.Finish("Wheel "+(i+1),engine);
                t.localPosition=new Vector3((i-1)*.047f,.006f,0);
            }
        }

        static void RailCargo(Transform root,PocketRail game)
        {
            game.upper=new[]{true,false,false,true,false};
            game.stops=new[]{.22f,.36f,.5f,.64f,.78f};
            game.cargo=new Transform[game.stops.Length];game.bursts=new Transform[game.stops.Length];
            for(int i=0;i<game.stops.Length;i++){
                float t=game.stops[i],x=RailX(t),y=RailY(t,game.upper[i])+.047f;
                var ink=game.upper[i]?RailSun:RailBlue;
                var parcel=new CutPaper();
                parcel.Round(RailNight,0,0,.089f,.082f,.012f,.002f);
                parcel.Round(ink,0,0,.075f,.067f,.007f,-.001f);
                parcel.Stroke(RailNight,0,-.034f,0,.034f,.008f,-.003f);
                parcel.Stroke(RailNight,-.038f,.009f,.038f,.009f,.005f,-.003f);
                parcel.Round(RailCream,.018f,-.01f,.019f,.011f,.002f,-.006f);
                var item=game.cargo[i]=parcel.Finish("Parcel "+(i+1),root);
                item.localPosition=new Vector3(x,y,-.012f);
                var shine=new CutPaper();
                for(int j=0;j<7;j++){
                    var angle=j*Mathf.PI*2/7;
                    shine.Spark(j%2==0?RailCream:ink,Mathf.Cos(angle)*.055f,Mathf.Sin(angle)*.055f,.014f,0);
                }
                var burst=game.bursts[i]=shine.Finish("Delivery "+(i+1),root);
                burst.localPosition=new Vector3(x,y,-.115f);
                burst.gameObject.SetActive(false);
            }
        }

        /// <summary>Create an editable two-route Playables game with hand, mouse and touch input.</summary>
        public static string Rail()
        {
            var root=StartScene("Pocket Rail");
            var volume=root.GetComponent<PolyVolume>();
            volume.centimetersPerUnit=21;
            volume.offset=new Vector3(0,0,.085f);
            var game=root.gameObject.AddComponent<PocketRail>();
            RailValley(root);
            RailCar(root,game);
            RailCargo(root,game);
            var panel=Rect(root,"Dispatch",0,0,1200,1200);
            var canvas=panel.gameObject.AddComponent<Canvas>();
            canvas.renderMode=RenderMode.WorldSpace;canvas.worldCamera=Camera.main;
            panel.localScale=Vector3.one*.001f;panel.sizeDelta=new Vector2(1200,1200);
            panel.localPosition=new Vector3(0,0,-.038f);
            XrSetup.PrepareCanvas(canvas);
            foreach(var hand in Object.FindObjectsByType<SpecsInteractor>(FindObjectsSortMode.None)){
                hand.directRadius=.11f;hand.pokeRadius=.024f;
            }
            var round=RoundPanel();
            Caption(panel,"Title","P O C K E T   R A I L",-148,496,824,83,54,RailCream,TextAnchor.MiddleLeft);
            game.score=Caption(panel,"Parcels","0 / 5",444,496,232,82,55,RailSun,TextAnchor.MiddleRight);
            Tile(panel,"Ribbon",RailNight,0,-335,1010,90,round,false);
            game.prompt=Caption(panel,"Instructions","Choose Sun or Moon to start",0,-335,1000,72,40,RailCream);
            Button Key(string name,int x,string color,int width){
                var key=Tile(panel,name,color,x,-514,width,136,round);
                var button=key.gameObject.AddComponent<Button>();Style(button,key);
                var label=Caption(key.transform,"Label",name,0,0,width,98,50,name=="Reset"?RailCream:RailNight);
                if(name=="Reset")game.resetLabel=label;
                return button;
            }
            game.sun=Key("Sun",-367,RailSun,372);
            game.moon=Key("Moon",32,RailBlue,372);
            game.reset=Key("Reset",402,RailSlate,314);
            game.sunLight=Tile(panel,"Sun signal",RailSun,-367,-420,122,9,null,false).gameObject;
            game.moonLight=Tile(panel,"Moon signal",RailBlue,32,-420,122,9,null,false).gameObject;
            game.sunLight.SetActive(false);game.moonLight.SetActive(false);
            Canvas.ForceUpdateCanvases();Selection.activeGameObject=root.gameObject;
            return Save("Pocket Rail");
        }
    }
}
