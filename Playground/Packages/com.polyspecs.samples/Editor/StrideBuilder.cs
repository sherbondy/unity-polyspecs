using UnityEditor;
using UnityEngine;
using UnityEngine.XR.Interaction.Toolkit;
using PolySpecs.XR;
using PolySpecs.XR.Editor;
using Object=UnityEngine.Object;

namespace PolySpecs.Arcade.Editor
{
    public static partial class ArcadeBuilder
    {
        [MenuItem("Tools/PolySpecs/Samples/Stride Sync")]
        static void StrideMenu()=>FinishLine();

        /// <summary>Build two custom Humanoid Avatars, one looping clip and a three-key race console.</summary>
        public static string FinishLine()
        {
            const string title="Stride Sync",green="40E5BE",amber="FFB947",pale="F4F9EF";
            const string navy="0B2036",edge="284966",track="173451";
            var root=StartScene(title);
            var volume=root.GetComponent<PolyVolume>();
            volume.centimetersPerUnit=15;volume.offset=new Vector3(0,-.012f,.425f);
            var cam=Camera.main;
            cam.transform.position=new Vector3(0,.51f,-2.84f);
            cam.transform.LookAt(Vector3.zero);cam.fieldOfView=42;cam.backgroundColor=C("081528");
            XrSetup.AddRig();
            var rig=Object.FindFirstObjectByType<PolyHands>();
            var manager=rig.GetComponent<XRInteractionManager>();
            foreach(var p in rig.GetComponentsInChildren<SpecsInteractor>()){
                p.directRadius=.07f;p.pokeRadius=.022f;p.pokeButtons=true;
            }
            var game=root.gameObject.AddComponent<StrideSync>();
            var controller=StrideController();
            game.mint=Walker(root,controller,false,-.343f,-.045f);
            game.amber=Walker(root,controller,true,.182f,.16f);
            var background=new SkyPaper();
            background.Rect(edge,0,.108f,.321f,2.27f,1.604f,.12f);
            background.Rect(navy,0,.108f,.312f,2.24f,1.58f,.113f);
            background.Rect("285072",0,.207f,.298f,2.18f,.965f,.052f);
            background.Rect("36617D",0,.36f,.293f,2.18f,.655f,.052f);
            background.Sun("FFC264",-.472f,.478f,.287f,.155f);
            background.Sun("FFF0BA",-.472f,.478f,.283f,.131f);
            for(int i=0;i<24;i++){
                float h=.13f+.2f*Mathf.Abs(Mathf.Sin(i*17.19f+.08f));
                float x=-1.031f+.09f*i;
                background.Rect("23425E",x,.184f+h*.5f,.274f,.097f,h,.007f);
                for(int j=0;j<3;j++)
                    background.Rect((i+j)%5==0?"FFCC77":"477493",x,.168f+h-j*.03f,.270f,.038f,.008f,.002f);
            }
            background.Rect("102941",0,-.031f,.26f,2.18f,.48f,.036f);
            for(int i=-10;i<=10;i++){
                float x=i*.1f;
                background.Strip("1A3A56",x,-.042f,.25f,.013f,.36f,-.09f);
            }
            background.Rect("1B405A",.68f,.785f,.257f,.755f,.153f,.052f);
            background.Make(root,"Stadium");
            Label(root,"Race name","STRIDE SYNC",pale,-.529f,.778f,.231f,.101f);
            game.clock=Label(root,"Finish gap","READY",amber,.68f,.778f,.222f,.078f);
            void Lane(string name,Animator actor,string color){
                var location=actor.transform.localPosition;
                var lane=Group(name+" track",root,0,location.y-.003f,location.z);
                Box(lane,"Tread",track,0,-.033f,0,2.18f,.066f,.32f);
                Box(lane,"Rail",color,0,-.024f,-.163f,2.176f,.024f,.008f);
                var laneArt=new SkyPaper();
                for(int i=-8;i<=8;i++)laneArt.Rect("7099AF",i*.098f,-.125f,-.002f,.008f,i%4==0?.06f:.03f,.002f);
                laneArt.Rect(color,StrideSync.StartX,0,-.003f,.017f,.29f,.002f);
                for(int col=0;col<2;col++)for(int row=0;row<8;row++)
                    laneArt.Rect((col+row)%2==0?pale:navy,StrideSync.FinishX+col*.038f,(row-3.5f)*.038f,-.003f,.038f,.038f,.001f);
                var detail=laneArt.Make(lane,name+" lines").transform;
                detail.localRotation=Quaternion.Euler(90,0,0);
                var ticket=new SkyPaper();
                ticket.Rect(navy,0,0,.008f,.15f,.087f,.035f);
                ticket.Make(lane,name+" tab",-1.003f,-.031f,-.179f);
                Label(lane,name+" number",name=="Mint"?"01":"02",color,-1.003f,-.033f,-.189f,.045f);
            }
            Lane("Mint",game.mint,green);
            Lane("Amber",game.amber,amber);
            Box(root,"Finish beam",pale,StrideSync.FinishX,.147f,.243f,.008f,1.063f,.008f);
            var flag=new SkyPaper();
            flag.Rect(green,0,0,0,.36f,.117f,.045f);
            var banner=flag.Make(root,"Trophy",.809f,.437f,.21f).transform;
            Label(banner,"Match","IN SYNC",navy,0,0,-.01f,.049f);
            game.finish=banner.gameObject;game.finish.SetActive(false);
            var deck=Group("Launch console",root,0,-.645f,-.162f);
            deck.localRotation=Quaternion.Euler(16,0,0);
            var board=new SkyPaper();
            board.Rect(edge,0,-.012f,.019f,2.23f,.474f,.077f);
            board.Rect(navy,0,0,.01f,2.207f,.452f,.073f);
            board.Rect("15344D",0,.116f,0,2.107f,.154f,.046f);
            board.Make(deck,"Start panel");
            game.instructions=Label(deck,"Call","Launch mint first",pale,-.4f,.115f,-.015f,.057f);
            var slot=Group("Timing",deck,.616f,.114f,0);
            var timing=new SkyPaper();
            timing.Rect("41617B",0,0,-.005f,.71f,.025f,.012f);
            float length=StrideSync.FinishX-StrideSync.StartX;
            float lead=length/(StrideSync.Pace*.246f)*(1/game.mint.humanScale-1/game.amber.humanScale);
            float width=.688f*StrideSync.Window/lead;
            timing.Rect(pale,0,0,-.008f,width,.065f,.015f);
            timing.Make(slot,"Window");
            var ready=new SkyPaper();ready.Rect(green,0,0,-.011f,width,.075f,.015f);
            game.window=ready.Make(slot,"Release").gameObject;
            game.window.SetActive(false);
            game.indicator=Box(slot,"Needle",amber,-.344f,0,-.019f,.017f,.104f,.014f);
            game.keys=new StrideKey[3];
            void Button(int id,float x,float width,string ink,string text){
                var t=Group(text,deck,x,-.087f,-.03f);
                var box=t.gameObject.AddComponent<BoxCollider>();box.size=new Vector3(width,.2f,.107f);
                var key=game.keys[id]=t.gameObject.AddComponent<StrideKey>();
                key.interactionManager=manager;key.race=game;key.lane=id;key.colliders.Clear();key.colliders.Add(box);
                key.cap=Group("Cap",t);
                var ring=new SkyPaper();ring.Rect(pale,0,0,.003f,width+.035f,.224f,.058f);
                key.ring=ring.Make(t,"Rim "+id).transform;key.ring.gameObject.SetActive(false);
                var face=new SkyPaper();
                face.Rect(track,0,-.01f,-.012f,width,.18f,.05f);
                face.Rect(ink,0,0,-.022f,width,.178f,.05f);
                face.Make(key.cap,"Key "+id);
                Label(key.cap,"Action",text,id==2?pale:navy,0,.002f,-.034f,.062f);
            }
            Button(0,-.675f,.69f,green,"MINT");
            Button(1,.088f,.69f,amber,"AMBER");
            Button(2,.765f,.52f,"2B506D","RESET");
            Selection.activeGameObject=root.gameObject;
            return Save(title);
        }
    }
}
