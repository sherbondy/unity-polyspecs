using UnityEditor;
using UnityEditor.Events;
using UnityEngine;
using UnityEngine.XR.Hands;
using UnityEngine.XR.Interaction.Toolkit;
using UnityEngine.XR.Interaction.Toolkit.Interactables;
using PolySpecs.XR;
using PolySpecs.XR.Editor;
using Object=UnityEngine.Object;

namespace PolySpecs.Arcade.Editor
{
    public static partial class ArcadeBuilder
    {
        [MenuItem("Tools/PolySpecs/Samples/Signal Garden")]
        static void GardenMenu()=>Garden();

        /// <summary>Create a five-note XR Hands instrument with a playable echo pattern and joint markers.</summary>
        public static string Garden()
        {
            var root=StartScene("Signal Garden");
            var volume=root.GetComponent<PolyVolume>();
            volume.centimetersPerUnit=20;volume.offset=new Vector3(0,0,.09f);
            XrSetup.AddRig();
            var game=root.gameObject.AddComponent<SignalGarden>();
            game.stage=Group("Meadow",root);
            var rig=game.hands=Object.FindFirstObjectByType<PolyHands>();
            rig.worldQueries=true;
            foreach(var pointer in rig.GetComponentsInChildren<SpecsInteractor>())
            {
                pointer.directRadius=.085f;pointer.pokeRadius=.02f;
            }
            var manager=rig.GetComponent<XRInteractionManager>();
            var challenge=root.gameObject.AddComponent<SpecsGesture>();
            challenge.source=SpatialSource.Left;challenge.extended=Fingers.None;
            challenge.curled=Fingers.Index|Fingers.Middle|Fingers.Ring|Fingers.Little;
            challenge.holdSeconds=.38f;
            UnityEventTools.AddPersistentListener(challenge.entered,game.Begin);
            var reset=VictorySign(root);
            UnityEventTools.AddPersistentListener(reset.entered,game.Home);
            game.speaker=Sound(root);
            game.victory=Effect("Flourish",420,.47f,4);
            game.tones=new AudioClip[5];game.notes=new XRSimpleInteractable[5];
            game.flowers=new Transform[5];game.sparks=new Transform[5];
            var meadow=game.stage;
            string[] colors={"FF8F79","FFCC62","88F79F","6EE8F9","BFA6FF"};
            string[] notes={"1","2","3","4","5"};
            float[] brightness={376,204,572,275,698};
            float[] heights={-.022f,.077f,.013f,.095f,-.013f};
            for(int i=0;i<5;i++){
                game.tones[i]=Effect("Petals "+notes[i],brightness[i],.16f);
                float x=(i-2)*.244f,y=heights[i];
                var plant=Group("Flower "+notes[i],meadow,x,y,0);
                var collider=plant.gameObject.AddComponent<SphereCollider>();collider.radius=.10f;
                var note=game.notes[i]=plant.gameObject.AddComponent<XRSimpleInteractable>();
                note.interactionManager=manager;
                var bloom=game.flowers[i]=Group("Bloom",plant);
                int petals=i+5;
                for(int j=0;j<petals;j++){
                    float a=2*Mathf.PI*j/petals;
                    var p=Orb(bloom,"Petal "+j,colors[i],.053f*Mathf.Cos(a),.053f*Mathf.Sin(a),0,.061f,true);
                    p.localScale=new Vector3(.086f,.054f-(i*.003f),.036f);
                    p.localEulerAngles=new Vector3(0,-12,360f*j/petals);
                }
                Orb(bloom,"Core",White,0,0,-.016f,.072f);
                Orb(bloom,"Stamen",Gold,0,0,-.04f,.042f,true);
                Arc(bloom,"Outline",colors[i],.104f,.108f,0,360,.022f,48);
                game.sparks[i]=Arc(bloom,"Resonance",White,.113f,.121f,0,360,0,48);
                game.sparks[i].gameObject.SetActive(false);
                Box(plant,"Stem","50F5C3",0,(-.227f-y)*.5f,.047f,.007f,y+.227f,.006f);
                var leaf=Orb(plant,"Leaf",Mint,(i%2==0?1:-1)*.031f,-.15f,.045f,.063f,true);
                leaf.localEulerAngles=new Vector3(0,0,i%2==0?31:-31);
                leaf.localScale=new Vector3(.08f,.033f,.026f);
                Arc(plant,"Ledge",colors[i],.061f,.067f,213,327,.034f,22).localPosition=new Vector3(0,-.182f-y,.034f);
                Label(meadow,"Number "+i,notes[i],colors[i],x,-.297f,-.01f,.045f);
            }
            Label(meadow,"Title","S I G N A L       G A R D E N",White,0,.54f,0,.056f);
            game.left=Label(meadow,"Left","L  —","A7CEFF",-.36f,.414f,0,.035f);
            game.right=Label(meadow,"Right","R  —",Mint,.36f,.414f,0,.035f);
            game.points=Label(meadow,"Counter","0 / 5",Gold,0,.414f,0,.055f);
            game.prompt=Label(meadow,"Prompt","Touch a bloom or pinch from afar",White,0,.294f,0,.042f);
            XRSimpleInteractable Button(float x,string name,string color,out TextMesh caption)
            {
                var t=Group(name,meadow,x,-.458f,-.026f);
                var c=t.gameObject.AddComponent<BoxCollider>();c.size=new Vector3(.34f,.104f,.026f);
                var note=t.gameObject.AddComponent<XRSimpleInteractable>();
                note.interactionManager=manager;
                Box(t,"Glow",color,0,-.044f,0,.305f,.005f,.002f);
                caption=Label(t,"Caption",name,color,0,0,-.013f,.048f);
                return FocusButton(note,caption,color);
            }
            game.echo=Button(-.213f,"Echo",Gold,out game.echoText);
            game.place=Button(.213f,"Place",Mint,out game.placeText);
            game.leftHand=VisualSetup.InstallSkeleton(rig,Handedness.Left);
            game.rightHand=VisualSetup.InstallSkeleton(rig,Handedness.Right);
            game.markers=new Transform[52];
            game.leftHand.joints.CopyTo(game.markers,0);game.rightHand.joints.CopyTo(game.markers,26);
            Selection.activeGameObject=root.gameObject;
            return Save("Signal Garden");
        }
    }
}
