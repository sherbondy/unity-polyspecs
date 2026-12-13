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
        [MenuItem("Tools/PolySpecs/Samples/Beacon Atlas")]
        static void BeaconMenu()=>Beacon();

        /// <summary>Create a scrolling world-space station chart and an editable uGUI text field.</summary>
        public static string Beacon()
        {
            const string ivory="FFF8E6",lime="B8FF96",iris="8059F3",slate="173352",sun="FF996E";
            var root=StartScene("Beacon Atlas");
            var volume=root.GetComponent<PolyVolume>();volume.centimetersPerUnit=21;volume.offset=new Vector3(0,0,.045f);
            var game=root.gameObject.AddComponent<BeaconAtlas>();
            game.paper=C(ivory);game.active=C(lime);game.warning=C(sun);game.idle=C(slate);
            var island=game.island=Group("Signal island",root,-.29f,.145f,.01f);
            island.localEulerAngles=new Vector3(-17,0,0);
            var tower=Group("Survey tower",island);
            Transform Plinth(Transform p,string name,string color,float y,float width,float height)
            {
                var t=Disc(p,name,color,0,y,0,width,height,true);t.localEulerAngles=Vector3.zero;return t;
            }
            Plinth(island,"Bottom",slate,-.081f,.37f,.048f);
            Plinth(island,"Ribbon",iris,-.054f,.404f,.016f);
            Plinth(island,"Terrace","457675",-.03f,.427f,.04f);
            Plinth(island,"Moss","80C8A1",-.006f,.41f,.013f);
            Plinth(tower,"Footing",Ink,.013f,.14f,.031f);
            for(int i=0;i<5;i++)Plinth(tower,"Stripe",i%2==0?ivory:sun,.044f+.032f*i,.102f-i*.007f,.032f);
            Plinth(tower,"Rail",Ink,.197f,.106f,.012f);
            Plinth(tower,"Light",Gold,.226f,.062f,.048f);
            Plinth(tower,"Hood",Red,.254f,.09f,.014f);
            Orb(tower,"Cap",sun,0,.26f,0,.061f,true);
            game.sweep=Group("Optic",tower,0,.226f,0);
            for(int i=0;i<3;i++)Orb(game.sweep,"Signal",Gold,.047f+.024f*i,0,0,.019f-.004f*i);
            game.lights=new GameObject[3];game.markers=new GameObject[3];
            for(int j=0;j<3;j++){
                float x=j==0?-.129f:j==1?.137f:.052f,z=j==0?.013f:j==1?-.044f:-.157f;
                var p=Group("Relay "+j,island,x,0,z);
                Plinth(p,"Base",slate,.015f,.053f,.03f);
                Plinth(p,"Mast",ivory,.047f,.016f,.048f);
                Orb(p,"Receiver",slate,0,.071f,0,.039f,true);
                game.lights[j]=Orb(p,"Lit",lime,0,.071f,0,.047f).gameObject;game.lights[j].SetActive(false);
                var marker=game.markers[j]=Group("Next",p,0,.125f).gameObject;
                Box(marker.transform,"Pointer",Gold,0,0,0,.026f,.026f,.026f).localEulerAngles=new Vector3(15,20,45);
                marker.SetActive(j==0);
            }
            var panel=Rect(root,"Field terminal",0,0,1200,1200);
            var canvas=panel.gameObject.AddComponent<Canvas>();canvas.renderMode=RenderMode.WorldSpace;canvas.worldCamera=Camera.main;
            panel.localScale=Vector3.one*.001f;panel.sizeDelta=new Vector2(1200,1200);panel.localPosition=new Vector3(0,0,-.025f);
            XrSetup.PrepareCanvas(canvas);
            foreach(var hand in Object.FindObjectsByType<SpecsInteractor>(FindObjectsSortMode.None)){
                hand.directRadius=.11f;hand.pokeRadius=.023f;
            }
            var round=RoundPanel();
            Caption(panel,"Title","B E A C O N    A T L A S",-182,542,780,87,50,ivory,TextAnchor.MiddleLeft);
            game.step=Caption(panel,"Stations","0 / 3",481,542,170,76,47,ivory);
            game.stamps=new Image[3];
            for(int i=0;i<3;i++)
                game.stamps[i]=Tile(panel,"Station "+i,slate,255+49*i,542,34,34,round,false);
            Tile(panel,"Rule",slate,0,480,1146,4,null,false);
            game.prompt=Caption(panel,"Objective","Find   Fern",-290,-143,560,88,57,lime);
            Caption(panel,"Heading","STATION                CODE",266,407,552,79,37,ivory);
            var scroll=Tile(panel,"Chart","132A43",284,69,591,568,round);
            var chart=game.chart=scroll.gameObject.AddComponent<ScrollRect>();
            var view=chart.viewport=Rect(scroll.transform,"View",-28,0,502,526);
            view.gameObject.AddComponent<RectMask2D>();
            var content=chart.content=Rect(view,"Directory",0,0,502,game.names.Length*106);
            content.anchorMin=content.anchorMax=content.pivot=new Vector2(.5f,1);content.anchoredPosition=Vector2.zero;
            chart.horizontal=false;chart.vertical=true;chart.movementType=ScrollRect.MovementType.Clamped;
            chart.decelerationRate=.07f;chart.scrollSensitivity=40;
            for(int i=0;i<game.names.Length;i++){
                var row=Tile(content,"Station "+game.names[i],i%2==0?slate:"14263D",0,-53-i*106,499,99,round);
                row.rectTransform.anchorMin=row.rectTransform.anchorMax=new Vector2(.5f,1);row.rectTransform.anchoredPosition=new Vector2(0,-53-i*106);
                var select=row.gameObject.AddComponent<Button>();Style(select,row);
                UnityEventTools.AddIntPersistentListener(select.onClick,game.Choose,i);
                Caption(row.transform,"Station",game.names[i],-70,0,298,74,47,ivory,TextAnchor.MiddleLeft);
                Caption(row.transform,"Code",game.codes[i],157,0,140,74,47,lime);
            }
            var rail=Tile(scroll.transform,"Chart rail",Ink,252,0,52,510,round);
            var bar=chart.verticalScrollbar=rail.gameObject.AddComponent<Scrollbar>();
            var thumb=Tile(rail.transform,"Thumb",iris,0,0,43,160,round);
            thumb.rectTransform.sizeDelta=new Vector2(-10,0);
            bar.direction=Scrollbar.Direction.BottomToTop;bar.handleRect=thumb.rectTransform;bar.value=1;bar.size=.55f;
            bar.targetGraphic=thumb;bar.numberOfSteps=0;
            var field=Tile(panel,"Call sign",slate,-221,-325,696,126,round);
            var input=game.entry=field.gameObject.AddComponent<InputField>();Style(input,field);
            input.textComponent=Caption(field.transform,"Value","",0,0,573,100,54,ivory);
            input.textComponent.supportRichText=false;
            input.placeholder=Caption(field.transform,"Hint","Three-letter code",0,0,583,100,44,"C9D9F6");
            input.contentType=InputField.ContentType.Alphanumeric;input.characterLimit=3;
            var send=Tile(panel,"Transmit",iris,364,-325,409,126,round);
            game.send=send.gameObject.AddComponent<Button>();Style(game.send,send);
            game.action=Caption(send.transform,"Send","Send",0,0,328,94,51,ivory);
            UnityEventTools.AddPersistentListener(game.send.onClick,game.Transmit);
            game.send.interactable=false;
            game.status=Caption(panel,"Feedback","Scroll the chart. Tap a row or type its code.",0,-497,1160,86,46,ivory);
            Canvas.ForceUpdateCanvases();Selection.activeGameObject=root.gameObject;
            return Save("Beacon Atlas");
        }
    }
}
