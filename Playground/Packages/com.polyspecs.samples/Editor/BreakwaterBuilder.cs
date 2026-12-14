using System.Collections.Generic;
using UnityEditor;
using UnityEngine;
using UnityEngine.XR.Interaction.Toolkit;
using UnityEngine.XR.Interaction.Toolkit.Interactors;
using PolySpecs.XR;
using PolySpecs.XR.Editor;
using Object=UnityEngine.Object;

namespace PolySpecs.Arcade.Editor
{
    public static partial class ArcadeBuilder
    {
        [MenuItem("Tools/PolySpecs/Samples/Breakwater")]
        static void BreakwaterMenu()=>TidalPort();

        /// <summary>Build the terrain channel, three voyages and an interaction group per input source.</summary>
        public static string TidalPort()
        {
            var root=StartScene("Breakwater");
            var volume=root.GetComponent<PolyVolume>();
            volume.centimetersPerUnit=14;volume.offset=new Vector3(0,.008f,.236f);
            var cam=Camera.main;
            cam.transform.position=new Vector3(0,1.34f,-2.28f);
            cam.transform.LookAt(Vector3.zero);cam.fieldOfView=47;
            cam.backgroundColor=C("10263A");
            XrSetup.AddRig();
            var rig=Object.FindFirstObjectByType<PolyHands>();
            var manager=rig.GetComponent<XRInteractionManager>();
            foreach(var p in rig.GetComponentsInChildren<SpecsInteractor>()){
                p.directRadius=.076f;p.pokeRadius=.022f;p.pokeButtons=true;
                var group=Group(p.source+" helm",rig.transform).gameObject.AddComponent<XRInteractionGroup>();
                group.interactionManager=manager;
                group.startingGroupMembers=new List<Object>{p};
            }
            var game=root.gameObject.AddComponent<Breakwater>();
            var a=new HarborArt();
            CoastalBanks(root,game,a);
            const string dark="102D42",cream="FFF2CF",aqua="59F2CF",lemon="FFCA58";
            var sky=Group("Manifest",root,0,.481f,.43f);
            sky.localRotation=Quaternion.Euler(28,0,0);
            var sign=new SkyPaper();
            sign.Rect("0B1E31",0,-.01f,.034f,1.067f,.174f,.05f);
            sign.Rect("39788C",0,0,.022f,1.071f,.172f,.05f);
            sign.Rect(dark,0,0,.009f,1.054f,.155f,.046f);
            sign.Rect("265367",.352f,0,0,.315f,.13f,.036f);
            sign.Make(sky,"Harbor sign");
            Label(sky,"Title","BREAKWATER",cream,-.162f,.002f,-.011f,.078f);
            game.count=Label(sky,"Count","0 / 3",aqua,.352f,.021f,-.013f,.056f);
            game.markers=new GameObject[3];
            for(int i=0;i<3;i++){
                Box(sky,"Bay", "102C40",.278f+i*.074f,-.034f,-.012f,.057f,.013f,.003f);
                var mark=Box(sky,"Load "+i,lemon,.278f+i*.074f,-.034f,-.016f,.057f,.013f,.003f);
                mark.gameObject.SetActive(false);game.markers[i]=mark.gameObject;
            }
            var deck=Group("Console",root,0,-.255f,-.787f);
            deck.localRotation=Quaternion.Euler(35,0,0);
            var plate=new SkyPaper();
            plate.Rect("0B1F31",0,-.021f,.076f,2.08f,.377f,.055f);
            plate.Rect("43879A",0,0,.036f,2.08f,.368f,.058f);
            plate.Rect("15384F",0,0,.024f,2.056f,.345f,.047f);
            plate.Rect("0B2339",0,.091f,.009f,1.963f,.113f,.027f);
            plate.Rect("317084",-.513f,-.064f,0,.006f,.158f,0);
            plate.Rect("317084",.513f,-.064f,0,.006f,.158f,0);
            plate.Make(deck,"Panel");
            game.prompt=Label(deck,"Radio","Lower the red banks with 1",cream,0,.092f,-.008f,.061f);
            game.keys=new BreakwaterKey[6];
            game.raised=new GameObject[3];game.lanes=new GameObject[3];game.buoys=new Transform[3];
            BreakwaterKey Key(int id,string name,float x,float w,string ink,string text)
            {
                var t=Group(name,deck,x,-.065f,-.022f);
                var box=t.gameObject.AddComponent<BoxCollider>();box.size=new Vector3(w,.167f,.119f);
                var key=game.keys[id]=t.gameObject.AddComponent<BreakwaterKey>();
                key.interactionManager=manager;key.harbor=game;key.key=id;key.colliders.Clear();key.colliders.Add(box);
                key.cap=Group(name+" switch",t);
                var led=new SkyPaper();led.Rect("FDD26D",0,0,-.005f,w+.034f,.18f,.052f);
                key.ring=led.Make(t,name+" rim").gameObject;key.ring.SetActive(false);
                var face=new SkyPaper();face.Rect("0D243D",0,-.009f,-.012f,w+.005f,.154f,.043f);
                face.Rect(ink,0,0,-.021f,w,.145f,.042f);
                face.Make(key.cap,name+" key");
                var label=Label(key.cap,name+" label",text,id<3||id==4?dark:cream,0,.006f,-.035f,
                    id<3?.079f:id==4?.058f:.041f);
                key.focusBar=Box(key.cap,name+" focus",lemon,0,-.054f,-.029f,w*.47f,.009f,.006f).gameObject;
                key.focusBar.SetActive(false);
                if(id==4){
                    var ok=new SkyPaper();ok.Rect(aqua,0,0,-.027f,w,.145f,.042f);
                    key.ready=ok.Make(key.cap,"Passage open").gameObject;key.ready.SetActive(false);
                    game.sail=label;
                }
                return key;
            }
            for(int i=0;i<3;i++){
                int number=i+1;
                var key=Key(i,"Bank "+number,(i-1)*.318f,.257f,cream,number.ToString());
                var t=game.buoys[i]=Group("Shoal "+number,root,(i-1)*.36f,i==2?-.108f:.002f,0);
                a.Round("D63730",0,0,0,.052f,.018f,.9f);
                a.Round("FFF3CF",0,.018f,0,.047f,.017f,1);
                a.Round("FE5035",0,.035f,0,.047f,.06f,.54f);
                a.Round("762D2B",0,.095f,0,.027f,.009f);
                a.Round(lemon,0,.104f,0,.012f,.014f);
                var buoy=game.raised[i]=a.Make(t,"Buoy "+number).gameObject;
                buoy.SetActive(i!=2);
                var ring=Arc(t,"Linked "+number,lemon,.127f,.139f,0,360,0,48);
                ring.localEulerAngles=new Vector3(90,0,0);
                key.outline=ring.gameObject;ring.gameObject.SetActive(false);
                var lane=game.lanes[i]=Group("Open "+number,root,(i-1)*.36f,Breakwater.Sea+.006f,0).gameObject;
                var water=Arc(lane.transform,"Marker",aqua,.054f,.061f,0,360,0,32);
                water.localEulerAngles=new Vector3(90,0,0);lane.SetActive(i==2);
            }
            Key(3,"Hint",-.65f,.19f,"37687D","Hint");
            Key(4,"Sail",.775f,.414f,"A0CBD0","Sail");
            Key(5,"Reset",-.887f,.206f,"37687D","Reset");
            a.Finish();
            Selection.activeGameObject=root.gameObject;
            return Save("Breakwater");
        }
    }
}
