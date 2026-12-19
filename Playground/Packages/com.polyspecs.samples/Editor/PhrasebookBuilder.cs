using System;
using PolySpecs.XR.Editor;
using UnityEditor;
using UnityEngine;
using UnityEngine.UI;
using UnityEngine.UIElements;
using Text = UnityEngine.UI.Text;
using Button = UnityEngine.UI.Button;
using Object = UnityEngine.Object;

namespace PolySpecs.Arcade.Editor
{
    public static partial class ArcadeBuilder
    {
        [MenuItem("Tools/PolySpecs/Device checks/Phrasebook (uGUI)")]
        static void PhraseCanvas()=>PhrasebookScene(false);

        [MenuItem("Tools/PolySpecs/Device checks/Phrasebook (UI Toolkit)")]
        static void PhraseDocument()=>PhrasebookScene(true);

        /// <summary>Create an editable text challenge for the canvas or panel renderer.</summary>
        public static string PhrasebookScene(bool toolkit)
        {
            string title=toolkit?"Phrasebook Toolkit":"Phrasebook Canvas";
            var root=StartScene(title);
            var go=root.gameObject;
            go.SetActive(false);
            if(toolkit)
            {
                Object.DestroyImmediate(root.GetComponent<PolyVolume>());
                var camera=Camera.main;
                camera.orthographic=true;
                camera.orthographicSize=3;
                camera.aspect=1.6f;
                camera.backgroundColor=C("101B30");
                camera.gameObject.AddComponent<PolyScreen>().aspectRatio=1.6f;
                var settings=ScriptableObject.CreateInstance<PanelSettings>();
                settings.referenceResolution=new Vector2Int(1088,680);
                settings.scaleMode=PanelScaleMode.ScaleWithScreenSize;
                settings.screenMatchMode=PanelScreenMatchMode.Expand;
                AssetDatabase.CreateAsset(settings,dir+"/Paper.asset");
                var panel=go.AddComponent<UIDocument>();
                panel.panelSettings=settings;
                var tree=AssetDatabase.LoadAssetAtPath<VisualTreeAsset>("Packages/com.polyspecs.samples/Runtime/Phrasebook.uxml");
                if(!tree)throw new InvalidOperationException("Import the Phrasebook UXML.");
                panel.visualTreeAsset=tree;
                go.AddComponent<Phrasebook>().panel=panel;
            }
            else
            {
                var volume=root.GetComponent<PolyVolume>();
                volume.centimetersPerUnit=31;volume.offset=new Vector3(0,0,.06f);
                var game=go.AddComponent<Phrasebook>();
                var sheet=Rect(root,"Phrasebook",0,0,1088,680);
                var canvas=sheet.gameObject.AddComponent<Canvas>();
                canvas.renderMode=RenderMode.WorldSpace;canvas.worldCamera=Camera.main;
                sheet.localScale=Vector3.one*.001f;
                sheet.sizeDelta=new Vector2(1088,680);sheet.localPosition=new Vector3(0,0,-.025f);
                XrSetup.PrepareCanvas(canvas);
                foreach(var hand in HandInteractors()){hand.directRadius=.11f;hand.pokeRadius=.023f;}
                var round=RoundPanel();
                Tile(sheet,"Paper","101B30",0,0,1088,680,round,false);
                Tile(sheet,"Accent","CEFC75",-473,242,14,47,null,false);
                Caption(sheet,"Title","PHRASEBOOK    /    uGUI",-36,242,812,66,30,"CEFC75",TextAnchor.MiddleLeft);
                game.goal=Caption(sheet,"Prompt","Type   café",0,113,948,104,67,"F9F9F0",TextAnchor.MiddleLeft);
                var box=Tile(sheet,"Phrase","213953",-132,-34,682,121,round);
                var input=game.entry=box.gameObject.AddComponent<InputField>();Style(input,box);
                input.textComponent=Caption(box.transform,"Value","",0,0,604,91,48,"F9F9F0",TextAnchor.MiddleLeft);
                input.textComponent.supportRichText=false;
                input.placeholder=Caption(box.transform,"Hint","Tap to type",0,0,605,94,38,"BDCDDB",TextAnchor.MiddleLeft);
                input.contentType=InputField.ContentType.Standard;
                input.characterLimit=48;
                var button=Tile(sheet,"Send","CEFC75",357,-34,231,121,round);
                game.send=button.gameObject.AddComponent<Button>();Style(game.send,button);
                game.next=Caption(button.transform,"Next","Check",0,0,220,96,43,"101B30");
                game.hint=Caption(sheet,"Feedback","Use the accent on the last letter",0,-178,948,92,33,"B9CFDE",TextAnchor.MiddleLeft);
                Caption(sheet,"Footer","Practice text only    /    No text is saved",0,-262,948,60,24,"9CB7CC",TextAnchor.MiddleLeft);
            }
            go.SetActive(true);
            Canvas.ForceUpdateCanvases();
            return Save(title);
        }
    }
}
