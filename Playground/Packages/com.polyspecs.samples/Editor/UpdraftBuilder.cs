using UnityEditor;
using UnityEngine;
using UnityEngine.XR.Interaction.Toolkit;
using PolySpecs.XR;
using PolySpecs.XR.Editor;
using Object=UnityEngine.Object;
using Kind=PolySpecs.Arcade.UpdraftControl.Instrument;

namespace PolySpecs.Arcade.Editor
{
    public static partial class ArcadeBuilder
    {
        [MenuItem("Tools/PolySpecs/Samples/Updraft")]
        static void UpdraftMenu()=>BalloonStation();

        /// <summary>Make a hand-operated balloon station with custom XRI instruments and two envelope detail levels.</summary>
        public static string BalloonStation()
        {
            var root=StartScene("Updraft");
            var volume=root.GetComponent<PolyVolume>();
            volume.centimetersPerUnit=16;volume.offset=new Vector3(0,0,.14f);
            Camera.main.backgroundColor=C("0B1828");
            Camera.main.fieldOfView=46;
            XrSetup.AddRig();
            var rig=Object.FindFirstObjectByType<PolyHands>();
            foreach(var pointer in rig.GetComponentsInChildren<SpecsInteractor>()){
                pointer.directRadius=.083f;pointer.pokeRadius=.021f;
            }
            var manager=rig.GetComponent<XRInteractionManager>();
            var game=root.gameObject.AddComponent<Updraft>();
            UpdraftValley(root,game);
            var balloon=game.balloon=Group("Balloon",root,0,.138f,-.098f);
            var globe=game.envelope=Group("Envelope",balloon);
            var high=new SkyPaper();high.Globe(4,12);
            var low=new SkyPaper();low.Globe(1,12);
            var detailed=high.Make(globe,"Stitched envelope",0,0,0,true);
            var distant=low.Make(globe,"Distant envelope",0,0,0,true);
            var group=globe.gameObject.AddComponent<LODGroup>();
            group.SetLODs(new[]{new LOD(.186f,new Renderer[]{detailed}),new LOD(0,new Renderer[]{distant})});
            group.RecalculateBounds();
            var basket=game.basket=Group("Gondola",balloon);
            var cloth=new SkyPaper();
            cloth.Strip("302031",-.03f,-.145f,.007f,.006f,.082f,-11);
            cloth.Strip("302031",.03f,-.145f,.007f,.006f,.082f,11);
            cloth.Rect("F3AB52",0,-.192f,0,.077f,.044f,.007f);
            cloth.Rect("A65239",0,-.177f,-.005f,.084f,.012f,.005f);
            cloth.Rect("A65239",0,-.21f,-.005f,.074f,.01f,.004f);
            cloth.Make(basket,"Gondola seams");
            var flame=game.flare=Orb(basket,"Burner",Gold,0,-.137f,0,.037f).gameObject;
            flame.transform.localScale=new Vector3(.03f,.05f,.03f);flame.SetActive(false);
            var windsock=new SkyPaper();
            windsock.Poly("FF6B4C",0,0,-.026f,0,.026f,.109f,.011f,.109f,-.011f);
            windsock.Poly("FFF0CE",-.003f,.03f,.021f,.052f,.018f,.052f,-.018f,.03f,-.021f);
            windsock.Poly("FFF0CE",-.003f,.075f,.015f,.09f,.013f,.09f,-.013f,.075f,-.015f);
            game.windSock=windsock.Make(root,"Wind sock",.625f,.106f,.013f).transform;
            Box(root,"Post","183047",.625f,-.013f,.039f,.009f,.255f,.015f);
            var pad=new SkyPaper();
            pad.Rect("13283D",0,0,0,.236f,.032f,.015f);
            pad.Rect("F9D080",0,.013f,-.004f,.193f,.012f,.005f);
            pad.Make(root,"Launch pad",0,-.096f,-.028f);
            var frame=new SkyPaper();
            frame.Rect("6897A5",0,-.396f,.03f,1.702f,.522f,.072f);
            frame.Rect("153953",0,-.378f,.018f,1.68f,.493f,.068f);
            frame.Rect("3D7289",0,-.233f,.012f,1.590f,.126f,.06f);
            frame.Rect("0B253E",0,-.233f,.008f,1.578f,.114f,.057f);
            frame.Rect("4D8292",-.288f,-.463f,.008f,.006f,.228f,.003f);
            frame.Rect("4D8292",.285f,-.463f,.008f,.006f,.228f,.003f);
            frame.Make(root,"Flight deck");
            Label(root,"Title","U P D R A F T","FFF2CC",-.512f,.545f,-.013f,.071f);
            game.counter=Label(root,"Route","1 / 3","F0FDFF",-.074f,.543f,-.015f,.051f);
            game.message=Label(root,"Guide","Match both gold marks","FFF9E0",0,-.228f,-.018f,.058f);
            UpdraftControl Add(Kind kind,float x,float y,float width,float height)
            {
                var panel=Group(kind.ToString(),root,x,y,-.055f);
                var box=panel.gameObject.AddComponent<BoxCollider>();
                box.size=new Vector3(width,height,.115f);
                var control=panel.gameObject.AddComponent<UpdraftControl>();
                control.interactionManager=manager;control.station=game;control.kind=kind;
                control.colliders.Clear();control.colliders.Add(box);
                control.halo=Group(kind+" focus",panel);
                control.moving=Group(kind+" handle",panel);
                return control;
            }
            var wind=game.heading=Add(Kind.Heading,-.532f,-.473f,.423f,.31f);
            var slider=game.lift=Add(Kind.Lift,0,-.446f,.493f,.25f);
            var button=game.launch=Add(Kind.Launch,.536f,-.447f,.37f,.218f);
            var reset=Add(Kind.Reset,.584f,.537f,.284f,.115f);
            const string paper="F4EBCF",steel="8CB1C4",dark="091F37",turquoise="60F0CB";
            // The dial is a semicircle. A stop can be tapped or reached by
            // dragging the needle. Notches are spaced at 31 degrees.
            var dial=new SkyPaper();
            dial.Rect(dark,0,.027f,.028f,.408f,.248f,.094f);
            for(int i=-2;i<=2;i++){
                float a=i*31*Mathf.Deg2Rad;
                dial.Strip(steel,.117f*Mathf.Sin(a),.117f*Mathf.Cos(a),.012f,.011f,.033f,31*i);
            }
            dial.Make(wind.transform,"Compass");
            wind.goal=Group("Wind target",wind.transform);
            Disc(wind.goal,"Wind marker",Gold,0,.116f,-.005f,.041f,.009f);
            wind.matched=Disc(wind.goal,"Wind lock",turquoise,0,.116f,-.014f,.044f,.01f).gameObject;
            wind.matched.SetActive(false);
            var needle=new SkyPaper();
            needle.Poly(paper,-.044f,-.018f,0,0,.094f,.018f,0);
            needle.Sun(paper,0,0,-.046f,.029f);
            needle.Sun("19877D",0,0,-.048f,.012f);
            needle.Make(wind.moving,"Compass needle");
            Arc(wind.halo,"Grab ring",turquoise,.139f,.147f,17,163,-.022f,29);
            Label(wind.transform,"Dial caption","Wind",paper,0,-.09f,-.016f,.049f);
            var track=new SkyPaper();
            track.Rect(dark,0,0,.026f,.477f,.146f,.068f);
            track.Rect("406080",0,0,.008f,.373f,.022f,.011f);
            for(int i=-2;i<=2;i++)track.Sun("A8CCD1",i*.09f,0,.003f,.01f);
            track.Make(slider.transform,"Lift rail");
            slider.goal=Group("Lift target",slider.transform);
            Disc(slider.goal,"Lift marker",Gold,0,0,-.011f,.046f,.01f);
            slider.matched=Disc(slider.moving,"Lift lock",turquoise,0,0,-.066f,.042f,.012f).gameObject;
            slider.matched.SetActive(false);
            Disc(slider.moving,"Knuckle",paper,0,0,-.043f,.089f,.038f);
            Disc(slider.moving,"Inset","19877D",0,0,-.064f,.034f,.002f);
            var edge=new SkyPaper();edge.Rect(turquoise,0,0,.038f,.497f,.166f,.079f);edge.Make(slider.halo,"Rail focus");
            Label(slider.transform,"Rail caption","Lift",paper,0,-.12f,-.011f,.049f);
            void Cap(UpdraftControl key,string name,float w,float h,string fill)
            {
                var bottom=new SkyPaper();bottom.Rect(dark,0,-.012f,.02f,w+.025f,h+.032f,h*.5f);
                bottom.Make(key.transform,name+" post");
                var glow=new SkyPaper();glow.Rect(turquoise,0,0,-.008f,w+.028f,h+.028f,h*.55f);
                glow.Make(key.halo,name+" ring");
                var cap=new SkyPaper();cap.Rect(fill,0,0,-.038f,w,h,h*.5f);
                cap.Make(key.moving,name+" cap");
            }
            Cap(button,"Fly",.33f,.166f,"91ACBF");
            Cap(reset,"Reset",.25f,.093f,"416580");
            var active=new SkyPaper();active.Rect(turquoise,0,0,-.044f,.33f,.166f,.083f);
            game.readyKey=active.Make(button.moving,"Armed").gameObject;
            game.readyKey.SetActive(false);
            game.action=Label(button.moving,"Fly label","Fly",dark,0,.005f,-.054f,.071f);
            Label(reset.moving,"Reset label","Reset",paper,0,.003f,-.051f,.043f);
            wind.SetGoal(0);wind.SetValue(2);
            slider.SetGoal(3);slider.SetValue(0);
            foreach(var c in new[]{wind,slider,button,reset})c.halo.gameObject.SetActive(false);
            Selection.activeGameObject=root.gameObject;
            return Save("Updraft");
        }
    }
}
