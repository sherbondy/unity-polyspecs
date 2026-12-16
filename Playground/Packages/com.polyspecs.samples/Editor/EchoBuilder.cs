using UnityEditor;
using UnityEngine;
using UnityEngine.XR.Interaction.Toolkit;
using UnityEngine.XR.Interaction.Toolkit.Interactables;
using PolySpecs.XR;
using PolySpecs.XR.Editor;
using Object=UnityEngine.Object;

namespace PolySpecs.Arcade.Editor
{
    public static partial class ArcadeBuilder
    {
        [MenuItem("Tools/PolySpecs/Samples/Echo Keys")]
        static void EchoMenu()=>Echo();

        /// <summary>Create a four-key synthesizer and musical memory game, with a shared near and far XRI rig.</summary>
        public static string Echo()
        {
            const string ink="162039",cream="FFF3D9",screen="112E33",seafoam="79F6CC";
            var root=StartScene("Echo Keys");
            var volume=root.GetComponent<PolyVolume>();
            volume.centimetersPerUnit=20;volume.offset=new Vector3(0,0,.14f);
            XrSetup.AddRig();
            var rig=Object.FindFirstObjectByType<PolyHands>();
            foreach(var pointer in rig.GetComponentsInChildren<SpecsInteractor>()){
                pointer.directRadius=.1f;pointer.pokeRadius=.025f;
            }
            var manager=rig.GetComponent<XRInteractionManager>();
            var game=root.gameObject.AddComponent<EchoKeys>();
            string[] colors={"FF786A","FFCA58","51DEBE","99AAFF"};
            string[] shades={"A03D40","BC7026","167E79","5456BA"};
            string[] note={"C","E","G","A"};
            var art=new PanelArt();
            art.Panel("111B32",0,-.027f,.175f,1.307f,1.182f,.112f);
            art.Panel("918988",0,-.014f,.153f,1.29f,1.171f,.109f);
            art.Panel("E8D8C0",0,-.005f,.145f,1.286f,1.171f,.108f);
            art.Panel(cream,0,.009f,.12f,1.286f,1.16f,.108f);
            for(int i=0;i<4;i++)
                art.Panel(shades[i],-.543f+i*.026f,.472f,.09f,.023f,.067f,.011f,-17);
            Label(root,"Badge","ECHO KEYS","081024",-.19f,.46f,.035f,.069f);
            for(int i=0;i<13;i++){
                float x=.21f+i*.028f;
                art.Panel("B8AA9B",x,.474f,.092f,.017f,.084f,.0085f,-15);
                art.Panel(ink,x,.477f,.08f,.013f,.075f,.0065f,-15);
            }
            art.Panel("BDAC9C",0,.217f,.096f,1.166f,.31f,.059f);
            art.Panel(ink,0,.22f,.084f,1.154f,.296f,.056f);
            art.Panel(screen,0,.217f,.068f,1.132f,.275f,.049f);
            art.Panel("315152",.184f,.217f,.06f,.003f,.189f);
            game.score=Label(root,"Round","FREE PLAY",seafoam,-.179f,.3f,.015f,.038f);
            game.prompt=Label(root,"Prompt","Try a key or press Play",cream,-.179f,.221f,.015f,.052f);
            game.steps=new Renderer[5];
            game.dark=Paint("315255");game.pending=Paint("6F9490");
            for(int i=0;i<5;i++)
                game.steps[i]=Box(root,"Beat "+(i+1),"315255",-.179f+(i-2)*.108f,.136f,.029f,.096f,.017f,.004f).GetComponent<Renderer>();
            game.bars=new Transform[14];
            for(int i=0;i<14;i++){
                float x=.241f+i*.022f;
                for(int j=0;j<7;j++)art.Panel("1D4141",x,.221f+(j-3)*.024f,.052f,.013f,.009f);
                game.bars[i]=Box(root,"Band "+(i+1),i<9?seafoam:i<12?Gold:"FF8571",x,.221f,.024f,.013f,.009f,.004f);
            }
            art.Panel(ink,0,-.139f,.076f,1.155f,.36f,.061f);
            var keys=game.keys=new XRSimpleInteractable[4];
            game.voices=new AudioSource[4];game.colors=new Material[4];
            game.halos=new GameObject[4];game.faces=new Transform[4];

            XRSimpleInteractable Button(Transform button,float width,float height,TextMesh label,string tint)
            {
                button.gameObject.AddComponent<BoxCollider>().size=new Vector3(width,height,.036f);
                var target=button.gameObject.AddComponent<XRSimpleInteractable>();
                target.interactionManager=manager;
                return FocusButton(target,label,tint);
            }

            for(int i=0;i<4;i++){
                float x=(i-1.5f)*.277f;
                var key=Group("Note "+note[i],root,x,-.131f,-.054f);
                game.voices[i]=Sound(key);
                game.voices[i].volume=.56f;
                game.voices[i].panStereo=(i-1.5f)*.18f;
                game.colors[i]=Paint(colors[i]);
                var face=game.faces[i]=Group("Key cap",key);
                var cap=new PanelArt();
                cap.Panel(shades[i],0,-.012f,.052f,.247f,.287f,.044f);
                cap.Panel(colors[i],0,.006f,.028f,.247f,.287f,.044f);
                cap.Panel(cream,0,.13f,.019f,.152f,.004f,.002f);
                // Raised markers give each key a distinct pattern even in monochrome.
                for(int j=0;j<i+1;j++)cap.Panel(ink,(j-i*.5f)*.026f,-.079f,.018f,.015f,.015f,.0075f);
                cap.Finish(face,"Key"+i,note[i]+" cap","Inlay","Enamel");
                var label=Label(face,"Name",note[i],"081024",0,.032f,.002f,.113f);
                var halo=Arc(face,"Playing","FFFDEF",.081f,.094f,0,360,.004f,48);
                halo.localPosition=new Vector3(0,.032f,.004f);
                game.halos[i]=halo.gameObject;
                game.halos[i].SetActive(false);
                keys[i]=Button(key,.269f,.327f,label,cream);
                var focus=key.GetComponent<SpecsFocus>();
                focus.pressedTint=C(ink);focus.hoverTint=C("2D3757");
            }
            art.Panel("C3AE96",-.256f,-.441f,.065f,.611f,.155f,.048f);
            art.Panel(ink,-.256f,-.431f,.047f,.611f,.15f,.048f);
            art.Panel("B49F88",.315f,-.441f,.065f,.49f,.155f,.048f);
            art.Panel("44506A",.315f,-.431f,.047f,.49f,.15f,.048f);
            var play=Group("Play",root,-.256f,-.431f,-.035f);
            game.action=Label(play,"Action","Play",seafoam,0,.014f,-.004f,.067f);
            game.play=Button(play,.61f,.15f,game.action,seafoam);
            var reset=Group("Reset",root,.315f,-.431f,-.035f);
            game.reset=Button(reset,.49f,.15f,Label(reset,"Action","Reset",cream,0,.014f,-.004f,.058f),Gold);
            art.Finish(root,"Desktop","Keyboard case","Ivory and graphite","Deck");
            Selection.activeGameObject=root.gameObject;
            return Save("Echo Keys");
        }
    }
}
