using UnityEditor;
using UnityEngine;
using UnityEngine.UI;
using PolySpecs.XR.Editor;

namespace PolySpecs.Arcade.Editor
{
    public static partial class ArcadeBuilder
    {
        [MenuItem("Tools/PolySpecs/Samples/Field Notes")]
        static void FieldMenu()=>PhotoJournal();

        static void Brackets(Transform owner,float w,float h,float length,string tint)
        {
            for(int s=-1;s<=1;s+=2)for(int t=-1;t<=1;t+=2){
                Tile(owner,"Top or bottom",tint,s*(w-length)*.5f,t*(h-6)*.5f,length,6,null,false);
                Tile(owner,"Left or right",tint,s*(w-6)*.5f,t*(h-length)*.5f,6,length,null,false);
            }
        }

        /// <summary>Build a wildlife album with a live RenderTexture, three stills and a tracked uGUI canvas.</summary>
        public static string PhotoJournal()
        {
            var root=StartScene("Field Notes");
            Object.DestroyImmediate(root.GetComponent<PolyVolume>());
            var main=Camera.main;
            main.transform.position=Vector3.back*10;
            main.orthographic=true;main.orthographicSize=6.4f;main.aspect=1;
            main.backgroundColor=C(FieldNight);
            main.cullingMask=~(1<<28);
            var screen=main.gameObject.AddComponent<PolyScreen>();
            screen.aspectRatio=1;screen.widthMeters=0;screen.distanceMeters=.54f;
            var game=root.gameObject.AddComponent<FieldNotes>();
            var camera=game.viewfinder=Group("Viewfinder",root,0,0,-10).gameObject.AddComponent<Camera>();
            camera.orthographic=true;camera.orthographicSize=3.375f;
            camera.clearFlags=CameraClearFlags.SolidColor;camera.backgroundColor=C(FieldPink);
            camera.nearClipPlane=.1f;camera.farClipPlane=40;camera.allowHDR=false;camera.allowMSAA=false;
            camera.cullingMask=1<<28;camera.depth=-5;camera.enabled=false;
            Aviary(root,game);
            var panel=Rect(root,"Journal",0,0,1280,1280);
            var canvas=panel.gameObject.AddComponent<Canvas>();
            canvas.renderMode=RenderMode.WorldSpace;canvas.worldCamera=main;
            panel.localScale=Vector3.one*.01f;
            XrSetup.PrepareCanvas(canvas);
            var round=RoundPanel();
            Button Key(string name,string ink,float x,int w,string label,string tint)
            {
                var face=Tile(panel,name,ink,x,-514,w,134,round);
                var key=face.gameObject.AddComponent<Button>();
                Style(key,face);
                var text=Caption(face.transform,"Action",label,0,0,w-8,104,47,tint);
                if(name=="Reset")game.resetLabel=text;
                return key;
            }
            RawImage Display(Transform parent,string name,float x,float y,int w,int h)
            {
                var image=Rect(parent,name,x,y,w,h).gameObject.AddComponent<RawImage>();
                image.raycastTarget=false;
                return image;
            }
            Caption(panel,"Title","Field Notes",-378,543,395,96,69,FieldPaper,TextAnchor.MiddleLeft);
            game.prompt=Caption(panel,"Hint","Choose a bird to zoom in",113,539,560,89,38,FieldAqua);
            game.score=Caption(panel,"Count","0 / 3",499,543,154,86,54,FieldGold,TextAnchor.MiddleRight);
            Tile(panel,"Frame",FieldPaper,0,136,1168,664,null,false);
            game.monitor=Display(panel,"Live",0,136,1152,648);
            var marks=Rect(panel,"Focus marks",0,136,1152,648);
            game.reticle=Rect(marks,"Portrait",0,0,512,532).gameObject;
            Brackets(game.reticle.transform,512,532,69,FieldPaper);
            game.reticle.SetActive(false);
            game.subjects=new FieldSubject[3];
            game.prints=new RawImage[3];
            for(int i=0;i<3;i++){
                string name=game.birds[i].name;
                var keyFace=Tile(marks,"Focus "+name,FieldPaper,(i-1)*346,0,258,264);
                keyFace.color=new Color(1,1,1,.01f);
                var key=keyFace.gameObject.AddComponent<Button>();
                Style(key,keyFace);
                Brackets(keyFace.transform,236,242,34,FieldPaper);
                var subject=game.subjects[i]=key.gameObject.AddComponent<FieldSubject>();
                subject.index=i;subject.journal=game;subject.key=key;subject.frame=keyFace.rectTransform;
                var holder=Tile(panel,name+" print","27445A",(i-1)*393,-317,367,200,round,false);
                Caption(holder.transform,"Subject",name,0,0,280,100,44,FieldPaper);
                var photo=game.prints[i]=Display(holder.transform,"Still "+i,0,0,320,180);
                photo.enabled=false;
            }
            game.flash=Tile(marks,"Flash",FieldPaper,0,0,1152,648,null,false);
            game.flash.enabled=false;
            game.wide=Key("Wide",FieldPine,-414,324,"Zoom out",FieldPaper);
            game.shutter=Key("Shutter",FieldGold,0,442,"Shutter",FieldNight);
            game.reset=Key("Reset","325173",414,324,"Reset",FieldPaper);
            return Save("Field Notes");
        }
    }
}
