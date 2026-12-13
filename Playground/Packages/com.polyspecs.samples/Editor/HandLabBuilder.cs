using UnityEngine;
using UnityEngine.UI;
using UnityEditor;
using UnityEngine.XR.Hands;
using UnityEngine.XR.Interaction.Toolkit;
using UnityEngine.XR.Interaction.Toolkit.Interactors;
using UnityEngine.XR.Interaction.Toolkit.Interactables;
using UnityEngine.XR.Interaction.Toolkit.Filtering;
using PolySpecs.XR;
using PolySpecs.XR.Editor;

namespace PolySpecs.Arcade.Editor
{
    public static partial class ArcadeBuilder
    {
        [MenuItem("Tools/PolySpecs/Samples/Hand Lab")]
        static void LabMenu()=>Lab();

        /// <summary>Build a hands-only diagnostic with real XRI Poke Filter and uGUI interactions.
        /// A separate touch channel remains available for mouse and preview testing.</summary>
        public static string Lab()
        {
            var root=StartScene("Hand Lab");
            var volume=root.GetComponent<PolyVolume>();
            volume.centimetersPerUnit=21;volume.offset=new Vector3(0,0,.04f);
            var lab=root.gameObject.AddComponent<HandLab>();
            var rig=Group("Native XRI",null);
            var manager=rig.gameObject.AddComponent<XRInteractionManager>();
            var provider=rig.gameObject.AddComponent<PolyHands>();
            var touch=Group("Touch",rig).gameObject.AddComponent<SpecsInteractor>();
            touch.source=SpatialSource.Touch;touch.interactionManager=manager;touch.targeting=TargetMode.RayOnly;
            XRPokeInteractor Poke(SpatialSource side)
            {
                var poke=XrSetup.AddPoke(provider,side);
                poke.pokeDepth=.14f;poke.pokeHoverRadius=.105f;
                poke.pokeInteractionOffset=.014f;poke.clickUIOnDown=true;
                poke.requirePokeFilter=true;
                return poke;
            }
            lab.leftPoke=Poke(SpatialSource.Left);lab.rightPoke=Poke(SpatialSource.Right);
            lab.left=VisualSetup.InstallSkeleton(provider,Handedness.Left);
            lab.right=VisualSetup.InstallSkeleton(provider,Handedness.Right);
            lab.leftSkin=VisualSetup.InstallSkin(provider,Handedness.Left,Paint("438EB6",true),dir).gameObject;
            lab.rightSkin=VisualSetup.InstallSkin(provider,Handedness.Right,Paint("31A58B",true),dir).gameObject;
            var panel=Rect(root,"Instrument",0,0,1200,1200);
            var canvas=panel.gameObject.AddComponent<Canvas>();
            canvas.renderMode=RenderMode.WorldSpace;canvas.worldCamera=Camera.main;
            panel.localScale=Vector3.one*.001f;panel.sizeDelta=new Vector2(1200,1200);
            panel.localPosition=Vector3.zero;
            XrSetup.PrepareCanvas(canvas);
            var soft=RoundPanel();
            const string blue="8ED3FF",paper="F0FAFF",teal="104658",slate="183858";
            Caption(panel,"Title","H A N D    L A B",0,552,1110,82,52,paper);
            Tile(panel,"Top rule",teal,0,491,1090,4,null,false);
            lab.leftLabel=Caption(panel,"Left joints","L   /   waiting",-355,424,460,86,43,blue);
            lab.rightLabel=Caption(panel,"Right joints","R   /   waiting",355,424,460,86,43,Mint);
            for(int j=0;j<5;j++){
                var indicator=Tile(panel,"Estimated joint "+j,Gold,-52+26*j,424,13,13,null,false);
                indicator.transform.localEulerAngles=new Vector3(0,0,45);
            }
            lab.feedback=Caption(panel,"Contact","Reach forward with one index finger",0,320,1180,80,44,paper);
            var pad=Tile(panel,"Counter",teal,0,174,1070,155,soft);
            lab.pad=pad.gameObject.AddComponent<Button>();Style(lab.pad,pad);
            lab.action=Caption(pad.transform,"Taps","Poke to count",0,0,976,119,57,Mint);
            Toggle Setting(float x,string title,string color)
            {
                var tile=Tile(panel,title,slate,x,-11,336,129,soft);
                var t=tile.gameObject.AddComponent<Toggle>();Style(t,tile);
                Tile(tile.transform,"Socket",Ink,-119,0,49,49,soft,false);
                t.graphic=Tile(tile.transform,"Check",color,-119,0,32,32,null,false);
                t.isOn=true;
                Caption(tile.transform,"Name",title,30,0,231,90,37,paper);
                return t;
            }
            lab.skin=Setting(-368,"Mesh",Mint);
            lab.wires=Setting(0,"Bones",blue);
            lab.estimates=Setting(368,"Estimates",Gold);
            lab.level=Caption(panel,"Thickness","Weight   100%",-352,-188,386,95,42,paper);
            var track=Tile(panel,"Line weight",teal,210,-188,643,125,soft);
            var rail=Rect(track.transform,"Rail",0,0,556,10);
            Tile(rail,"Trough",Ink,0,0,556,10,null,false);
            var ink=Tile(rail,"Fill",Mint,0,0,556,10,null,false);ink.rectTransform.sizeDelta=Vector2.zero;
            var knob=Tile(rail,"Weight",paper,0,0,68,68,soft);
            var slider=lab.thickness=track.gameObject.AddComponent<Slider>();
            slider.minValue=.5f;slider.maxValue=2;slider.value=1;
            slider.fillRect=ink.rectTransform;slider.handleRect=knob.rectTransform;Style(slider,knob);
            Tile(panel,"Base rule",teal,0,-315,1090,4,null,false);
            XRSimpleInteractable Key(string name,float x,string color,out TextMesh label)
            {
                var t=Group(name,root,x,-.433f,-.003f);
                var collider=t.gameObject.AddComponent<BoxCollider>();
                collider.size=new Vector3(.492f,.126f,.046f);
                var target=t.gameObject.AddComponent<XRSimpleInteractable>();
                target.interactionManager=manager;
                var filter=t.gameObject.AddComponent<XRPokeFilter>();
                filter.pokeInteractable=target;filter.pokeCollider=collider;
                filter.pokeConfiguration=new PokeThresholdDatumProperty(new PokeThresholdData{
                    pokeDirection=PokeAxis.Z,interactionDepthOffset=.002f,enablePokeAngleThreshold=true,pokeAngleThreshold=70
                });
                label=Label(t,"Label",name,color,0,0,-.027f,.048f);
                Box(t,"Rule",color,0,-.043f,-.008f,.345f,.005f,.004f);
                return FocusButton(target,label,color);
            }
            lab.gate=Key("Right UI   ON",-.274f,Mint,out lab.gateLabel);
            lab.reset=Key("Reset",.274f,Gold,out _);
            Caption(panel,"Key","Blue + mint   /   tracked      Amber   /   estimated",0,-568,1190,75,35,paper);
            Canvas.ForceUpdateCanvases();Selection.activeGameObject=root.gameObject;
            return Save("Hand Lab");
        }
    }
}
