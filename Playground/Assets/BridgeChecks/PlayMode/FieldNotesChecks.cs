#if UNITY_EDITOR
using System.Collections;
using System.IO;
using System.Linq;
using NUnit.Framework;
using UnityEngine;
using UnityEngine.SceneManagement;
using UnityEngine.TestTools;
using UnityEditor.SceneManagement;
using PolySpecs.Arcade;

namespace PolySpecs.Checks
{
    public sealed class FieldNotesChecks
    {
        Scene scene;
        Camera view;
        FieldNotes game;
        float step;

        [UnitySetUp] public IEnumerator Load()
        {
            SpatialInput.Reset();
            step=Time.captureDeltaTime;
            Time.captureDeltaTime=1f/60;
            scene=EditorSceneManager.LoadSceneInPlayMode("Assets/PolySpecs Arcade/Field Notes/Field Notes.unity",
                new LoadSceneParameters(LoadSceneMode.Additive));
            yield return null;yield return null;
            game=scene.GetRootGameObjects().Select(o=>o.GetComponent<FieldNotes>()).Single(g=>g);
            view=game.wide.GetComponentInParent<Canvas>().worldCamera;
            Canvas.ForceUpdateCanvases();
            yield return null;
        }

        [UnityTearDown] public IEnumerator Close()
        {
            Time.captureDeltaTime=step;
            SpatialInput.Reset();
            SpecsHands.Lost(SpatialSource.Right);
            if(scene.isLoaded)yield return SceneManager.UnloadSceneAsync(scene);
        }

        void Render(string name)
        {
            game.viewfinder.Render();
            var target=new RenderTexture(1200,1200,24);
            var previous=RenderTexture.active;
            var previousTarget=view.targetTexture;
            var pixels=new Texture2D(1200,1200,TextureFormat.RGB24,false);
            try{
                view.targetTexture=target;
                view.Render();
                RenderTexture.active=target;
                pixels.ReadPixels(new Rect(0,0,1200,1200),0,0);
                pixels.Apply();
                Directory.CreateDirectory("Builds/Tests");
                File.WriteAllBytes("Builds/Tests/field-"+name+".png",pixels.EncodeToPNG());
            }finally{
                view.targetTexture=previousTarget;RenderTexture.active=previous;
                Object.Destroy(pixels);Object.Destroy(target);
            }
        }

        IEnumerator Press(Transform control,bool poke,int index=-1)
        {
            for(int i=0;i<3;i++){
                var p=control.position;
                if(poke&&i!=1)p-=Vector3.forward*.026f;
                var uv=view.WorldToViewportPoint(p);
                var ray=view.ViewportPointToRay(uv);
                if(poke)SpecsHands.Submit(SpatialSource.Right,Enumerable.Repeat(new Pose(p,Quaternion.identity),26).ToArray());
                else SpecsHands.Lost(SpatialSource.Right);
                bool pinch=!poke&&i==1;
                SpatialInput.Submit(SpatialSource.Right,poke?SpatialMode.Direct:SpatialMode.Ray,uv,ray,
                    p,Quaternion.LookRotation(ray.direction),null,pinch,pinch?1:0);
                yield return null;yield return null;
                if(i==0&&index>=0)Assert.AreEqual(index,game.hover,"No preview for "+control.name);
            }
            SpatialInput.Reset();SpecsHands.Lost(SpatialSource.Right);
            yield return null;
        }
        byte[] Read(RenderTexture target)
        {
            Assert.IsTrue(target&&target.IsCreated());
            var old=RenderTexture.active;
            var data=new Texture2D(target.width,target.height,TextureFormat.RGB24,false);
            try{
                RenderTexture.active=target;
                data.ReadPixels(new Rect(0,0,target.width,target.height),0,0);
                data.Apply();
                Assert.Greater(data.GetPixels32().Distinct().Count(),8,"An empty image reached the album");
                return data.EncodeToPNG();
            }finally{
                RenderTexture.active=old;
                Object.Destroy(data);
            }
        }
        [UnityTest] public IEnumerator FocusAndPhotograph()
        {
            Assert.AreEqual(game.viewfinder.targetTexture,game.monitor.texture);
            Assert.IsFalse(game.shutter.interactable);
            Render("start");
            yield return Press(game.subjects[1].transform,false,1);
            Assert.AreEqual(1,game.focus);
            yield return Press(game.wide.transform,true);
            Assert.AreEqual(-1,game.focus);
            var photos=new byte[3][];
            int count=0;
            foreach(int id in new[]{0,2,1}){
                var mark=game.subjects[id];
                for(int i=0;i<50&&!mark.gameObject.activeSelf;i++)yield return null;
                Assert.IsTrue(mark.gameObject.activeSelf);
                yield return Press(mark.transform,id!=2,id);
                Assert.AreEqual(id,game.focus);
                Assert.IsFalse(game.shutter.interactable);
                for(int i=0;i<60&&!game.ready;i++)yield return null;
                Assert.IsTrue(game.ready);
                Assert.IsTrue(game.shutter.interactable);
                Assert.AreEqual(1.42f,game.viewfinder.orthographicSize,.001f);
                Render("close-"+id);
                yield return Press(game.shutter.transform,id==2);
                Assert.AreEqual(++count,game.count);
                Assert.AreEqual(-1,game.focus);
                var image=game.prints[id];
                Assert.IsTrue(image.enabled);
                Assert.AreEqual(256,image.texture.width);
                Assert.AreEqual(144,image.texture.height);
                photos[id]=Read((RenderTexture)image.texture);
            }
            for(int i=0;i<40;i++)yield return null;
            Assert.IsTrue(game.complete);
            Render("album");
            for(int i=0;i<3;i++){
                CollectionAssert.AreEqual(photos[i],Read((RenderTexture)game.prints[i].texture),"Photo changed after capture");
                CollectionAssert.AreNotEqual(photos[i],photos[(i+1)%3],"Duplicate still");
            }
            yield return Press(game.reset.transform,true);
            Assert.IsFalse(game.complete);
            Assert.AreEqual(0,game.count);
            Assert.IsTrue(game.prints.All(p=>!p.texture&&!p.enabled));
        }
    }
}
#endif
