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
        [MenuItem("Tools/PolySpecs/Samples/Lightwell")]
        static void LightwellMenu()=>Well();

        /// <summary>Create three hand-operated circuit puzzles with shared paths and an illustrated twilight sky.</summary>
        public static string Well()
        {
            const string ink="100F28",rim="494665",ice="E0EEFF",violet="7C77AF",lit="78FDD3",sun="FFCA57";
            const float left=-.553f,board=.276f,pitch=.199f,depth=-.025f;
            var root=StartScene("Lightwell");
            Camera.main.fieldOfView=47;
            var volume=root.GetComponent<PolyVolume>();
            volume.centimetersPerUnit=20;volume.offset=new Vector3(0,0,.14f);
            XrSetup.AddRig();
            var rig=Object.FindFirstObjectByType<PolyHands>();
            foreach(var pointer in rig.GetComponentsInChildren<SpecsInteractor>()){
                pointer.directRadius=.087f;pointer.pokeRadius=.022f;
            }
            var manager=rig.GetComponent<XRInteractionManager>();
            var game=root.gameObject.AddComponent<Lightwell>();
            game.speaker=Sound(root);
            game.tick=Effect("Click",1700,.114f);
            game.bloom=Effect("Spark",3500,.29f,4);
            game.cool=Paint(violet);game.warm=Paint(lit);
            var art=new PanelArt();
            // The casing, grid and sky share one palette and draw together.
            art.Panel("080923",0,-.023f,.144f,1.736f,1.159f,.105f);
            art.Panel("696494",0,0,.13f,1.736f,1.159f,.105f);
            art.Panel("252143",0,0,.12f,1.713f,1.136f,.097f);
            art.Panel(ink,board,0,.099f,1.05f,1.05f,.062f);
            art.Panel("453D6C",left,.13f,.091f,.486f,.788f,.062f);
            art.Panel(ink,left,.13f,.082f,.472f,.774f,.056f);
            art.Panel("32264D",left,.361f,.074f,.445f,.285f,.046f);
            art.Panel("D58064",left,.33f,.065f,.171f,.171f,.0855f);
            art.Panel(sun,left,.33f,.061f,.147f,.147f,.0735f);
            for(int i=0;i<6;i++){
                float w=.426f-.052f*i;
                art.Panel("32264D",left,.331f-.016f*i,.056f,w,.004f+i*.0018f);
            }
            for(int i=-7;i<=7;i++){
                float h=.066f+.055f*Mathf.Sin(i*2.31f+i*i*.06f);
                art.Panel("1D193A",left+i*.028f,.228f+h*.5f,.046f,.031f,h,.009f);
            }
            for(int i=0;i<9;i++){
                float x=left+((i*13)%17-8)*.021f,y=.41f+.008f*((i*7)%9);
                art.Panel(i%3==0?sun:ice,x,y,.037f,i%3==0?.015f:.007f,.007f,0,45);
            }
            art.Panel(ink,left+.006f,.211f,.033f,.432f,.077f);
            Label(root,"Title","Lightwell","FFFAE1",left+.012f,.181f,-.021f,.092f);
            game.stageLabel=Label(root,"Stage","PUZZLE  1 / 3","B8AFF3",left+.012f,.083f,-.021f,.039f);
            art.Panel(rim,left,.031f,.035f,.36f,.004f);
            game.progress=Label(root,"Lights","0 / 3  stars",lit,left+.012f,-.034f,-.021f,.063f);
            Label(root,"Goal","Connect the sun",ice,left+.012f,-.127f,-.021f,.043f);
            game.prompt=Label(root,"Prompt","Tap a path to turn",sun,left+.012f,-.189f,-.021f,.045f);

            XRSimpleInteractable Button(Transform button,float w,float h,TextMesh caption)
            {
                button.gameObject.AddComponent<BoxCollider>().size=new Vector3(w,h,.036f);
                var target=button.gameObject.AddComponent<XRSimpleInteractable>();
                target.interactionManager=manager;
                return FocusButton(target,caption,ice);
            }
            XRSimpleInteractable Key(string name,float x,float y,float width,bool main=false)
            {
                art.Panel("100F2A",x,y-.011f,.071f,width,.108f,.038f);
                art.Panel(main?lit:"474368",x,y,.043f,width,.108f,.038f);
                var key=Group(name,root,x,y,depth);
                var caption=Label(key,"Text",name,main?ink:ice,0,.008f,0,.053f);
                var target=Button(key,width+.004f,.122f,caption);
                if(main){
                    game.action=caption;
                    var focus=target.GetComponent<SpecsFocus>();
                    focus.hoverTint=C("183873");focus.pressedTint=C("512347");
                }
                return target;
            }
            game.hint=Key("Hint",left,-.335f,.478f,true);
            game.undo=Key("Undo",left-.125f,-.47f,.227f);
            game.reset=Key("Reset",left+.125f,-.47f,.227f);

            // Only the port geometry rotates. One mesh per junction shape, one material per state.
            game.shapes=new Mesh[4];
            for(int k=0;k<4;k++){
                var wire=new PanelArt();
                wire.Panel(ice,0,0,0,.047f,.047f,.0235f);
                wire.Panel(ice,0,pitch*.25f,0,.031f,pitch*.5f);
                if(k==1||k==3)wire.Panel(ice,pitch*.25f,0,0,pitch*.5f,.031f);
                if(k>=2)wire.Panel(ice,0,-pitch*.25f,0,.031f,pitch*.5f);
                game.shapes[k]=wire.Solid("Port"+k);
            }
            var start=Lightwell.Scrambled(0);
            game.tiles=new XRSimpleInteractable[Lightwell.Count];
            game.wires=new MeshFilter[Lightwell.Count];
            game.filaments=new Renderer[Lightwell.Count];
            for(int i=0;i<Lightwell.Count;i++){
                float x=board+(i%5-2)*pitch,y=(i/5-2)*pitch;
                bool terminal=Lightwell.Terminal(i);
                art.Panel(terminal?"463957":"302C52",x,y,.017f,.186f,.186f,.038f);
                art.Panel(terminal?"292540":"201E3C",x,y+.002f,.013f,.177f,.175f,.034f);
                art.Panel("45405F",x,y,.009f,.016f,.016f,0,45);
                var cell=Group("Socket "+i,root,x,y,depth);
                var track=Group("Path",cell).gameObject;
                var filter=game.wires[i]=track.AddComponent<MeshFilter>();
                var face=game.filaments[i]=track.AddComponent<MeshRenderer>();
                if(start[i]!=0){
                    filter.sharedMesh=game.shapes[Lightwell.Shape(start[i],out int angle)];
                    track.transform.localRotation=Quaternion.Euler(0,0,-90*angle);
                }
                face.sharedMaterial=i==10||i==11?game.warm:game.cool;
                if(!terminal){
                    game.tiles[i]=Button(cell,.184f,.184f,null);
                    cell.gameObject.SetActive(start[i]!=0);
                    continue;
                }
                bool power=i==Lightwell.Source;
                // The star centre reuses the path material, so the connection is readable without sound.
                int rays=power?8:4;
                for(int j=0;j<rays;j++){
                    float a=360f*j/rays;
                    var tip=Quaternion.Euler(0,0,a)*new Vector3(0,.057f,0);
                    art.Panel(power?sun:"FA97A9",x+tip.x,y+tip.y,-.034f,.012f,power?.021f:.043f,.006f,a);
                }
                art.Panel(power?sun:"FA97A9",x,y,-.039f,.082f,.082f,power?.041f:.022f,45);
                if(!power){
                    art.Panel(ink,x,y,-.043f,.065f,.065f,.017f,45);
                    var heart=Box(cell,"Core",violet,0,0,-.024f,.039f,.039f,.004f);
                    heart.localRotation=Quaternion.Euler(0,0,45);
                    game.stars[(i==2?0:i==14?1:2)]=heart.GetComponent<Renderer>();
                }
            }
            game.marker=Arc(root,"Hint ring",sun,.058f,.069f,0,360,0,48);
            game.marker.gameObject.SetActive(false);
            art.Finish(root,"Well","Lightwell","Sundown","Console");
            Selection.activeGameObject=root.gameObject;
            return Save("Lightwell");
        }
    }
}
