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
    public sealed class GlowbrookChecks
    {
        Scene scene;
        Camera view;
        Glowbrook game;
        float step;

        [UnitySetUp] public IEnumerator Load()
        {
            SpatialInput.Reset();
            step=Time.captureDeltaTime;
            Time.captureDeltaTime=1f/60;
            scene=EditorSceneManager.LoadSceneInPlayMode("Assets/PolySpecs Arcade/Glowbrook/Glowbrook.unity",
                new LoadSceneParameters(LoadSceneMode.Additive));
            yield return null;yield return null;
            game=scene.GetRootGameObjects().Select(o=>o.GetComponent<Glowbrook>()).Single(g=>g);
            view=game.swap.GetComponentInParent<Canvas>().worldCamera;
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
                File.WriteAllBytes("Builds/Tests/brook-"+name+".png",pixels.EncodeToPNG());
            }finally{
                view.targetTexture=previousTarget;RenderTexture.active=previous;
                Object.Destroy(pixels);Object.Destroy(target);
            }
        }

        IEnumerator Press(Transform control,bool poke)
        {
            for(int i=0;i<3;i++){
                var p=control.position;
                if(control==game.keys[1].transform)p=game.insects[0].position;
                if(control==game.keys[2].transform&&game.gathered==1)p+=Vector3.up*1.3f;
                if(poke&&i!=1)p-=Vector3.forward*.65f;
                var uv=view.WorldToViewportPoint(p);
                var ray=view.ViewportPointToRay(uv);
                if(poke)SpecsHands.Submit(SpatialSource.Right,Enumerable.Repeat(new Pose(p,Quaternion.identity),26).ToArray());
                else SpecsHands.Lost(SpatialSource.Right);
                bool pinch=!poke&&i==1;
                SpatialInput.Submit(SpatialSource.Right,poke?SpatialMode.Direct:SpatialMode.Ray,uv,ray,
                    p,Quaternion.LookRotation(ray.direction),null,pinch,pinch?1:0);
                yield return null;yield return null;
                if(i==0&&control==game.keys[2].transform&&game.gathered==1){
                    Assert.AreEqual(2,game.preview);
                    Assert.GreaterOrEqual(game.trail.positionCount,4);
                    Render("hover");
                }
            }
        }

        IEnumerator Visit(int index,bool poke)
        {
            yield return Press(game.keys[index].transform,poke);
            Assert.IsTrue(game.travelling,"Did not start for "+index+" "+game.prompt.text);
            Assert.AreEqual(index,game.destination);
            bool link=false;
            int prior=game.at;
            for(int i=0;i<360&&game.travelling;i++){
                Assert.IsTrue(game.frog.isOnNavMesh);
                link|=game.frog.isOnOffMeshLink;
                yield return null;
            }
            Assert.IsFalse(game.travelling);
            Assert.AreEqual(index,game.at,"Did not arrive at stop "+index+" "+game.prompt.text);
            if(prior>=2||index>=2)Assert.IsTrue(link,"Expected a bridge crossing");
            Assert.Less(Vector3.Distance(game.frog.transform.position,game.stops[index].position),.22f);
            Assert.IsTrue(game.swap.interactable||game.won);
        }
        [UnityTest] public IEnumerator FindLightsAndReturnHome()
        {
            Assert.IsTrue(game.frog.isOnNavMesh);
            Assert.AreEqual(0,game.gathered);
            Render("start");
            yield return Press(game.keys[3].transform,false);
            Assert.AreEqual(1,game.blocked,"The far side is disconnected");
            yield return Visit(1,false);
            Assert.AreEqual(1,game.gathered);
            yield return Visit(2,true);
            Assert.AreEqual(2,game.gathered);
            yield return Press(game.keys[3].transform,false);
            Assert.AreEqual(2,game.blocked);
            Assert.IsFalse(game.travelling);
            yield return Press(game.swap.transform,true);
            Assert.IsTrue(game.east);
            yield return Visit(3,false);
            Assert.AreEqual(3,game.gathered);
            Assert.IsFalse(game.won);
            Render("far");
            yield return Visit(2,true);
            yield return Press(game.swap.transform,false);
            Assert.IsFalse(game.east);
            yield return Visit(0,false);
            Assert.IsTrue(game.won);
            Assert.AreEqual(5,game.moves);
            Assert.AreEqual("3 / 3",game.score.text);
            Assert.IsTrue(game.insects.All(t=>!t.gameObject.activeSelf));
            Render("home");
            yield return Press(game.reset.transform,true);
            Assert.IsFalse(game.won);
            Assert.AreEqual(0,game.gathered);
            Assert.IsTrue(game.insects.All(t=>t.gameObject.activeSelf));
        }
    }
}
#endif
