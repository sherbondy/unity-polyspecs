#if UNITY_EDITOR
using System;
using System.IO;
using System.Security.Cryptography;
using System.Collections;
using NUnit.Framework;
using UnityEngine;
using UnityEngine.TestTools;
using UnityEngine.SceneManagement;
using Object=UnityEngine.Object;

namespace PolySpecs.Checks
{
    public sealed class SpritePressChecks
    {
        [Serializable] sealed class Snapshot
        {
            public string version=Application.unityVersion;
            public string trial,capture;
            public int[] measurements;
            public int[] samples;
            public int width,height;
            public int checks,changes;
        }
        static string Hash(string file)
        {
            using var sha=SHA256.Create();
            return BitConverter.ToString(sha.ComputeHash(File.ReadAllBytes(file))).Replace("-","").ToLowerInvariant();
        }
        [UnityTest] public IEnumerator BuildAndBend()
        {
            var scene=SceneManager.CreateScene("Sprite Press "+Guid.NewGuid().ToString("N"));
            var host=new GameObject("Press");
            SceneManager.MoveGameObjectToScene(host,scene);
            var trial=host.AddComponent<SpritePressTrial>();
            SpriteRenderer Show(string name)
            {
                var node=new GameObject(name);
                node.transform.SetParent(host.transform,false);
                node.layer=28;
                node.transform.position=new Vector3(name=="Left"?-.63f:.63f,0,0);
                return node.AddComponent<SpriteRenderer>();
            }
            trial.left=Show("Left");trial.right=Show("Right");
            var eye=new GameObject("Camera");
            eye.transform.SetParent(host.transform,false);
            var camera=eye.AddComponent<Camera>();
            camera.enabled=false;
            camera.cullingMask=1<<28;
            camera.orthographic=true;camera.orthographicSize=1.25f;camera.aspect=4f/3;camera.allowHDR=false;
            camera.transform.position=Vector3.back*3;
            camera.clearFlags=CameraClearFlags.SolidColor;
            camera.backgroundColor=new Color(.035f,.04f,.05f,1);
            var old=RenderTexture.active;
            var rt=new RenderTexture(1024,768,24,RenderTextureFormat.ARGB32,RenderTextureReadWrite.sRGB){antiAliasing=1};
            var pixels=new Texture2D(1024,768,TextureFormat.RGBA32,false,false);
            camera.targetTexture=rt;
            var samples=new System.Collections.Generic.List<int>();
            void Sample()
            {
                camera.Render();camera.Render();
                RenderTexture.active=rt;
                pixels.ReadPixels(new Rect(0,0,rt.width,rt.height),0,0);
                RenderTexture.active=old;
                var colors=pixels.GetPixels32();
                foreach(var point in new[]{
                    new Vector2(-1.4f,0f),
                    new Vector2(-1.01f,-0.29f),
                    new Vector2(-0.92f,0.19f),
                    new Vector2(-0.35f,-0.28f),
                    new Vector2(-0.32f,0.16f),
                    new Vector2(-1.04f,0.46f),
                    new Vector2(-1.04f,0.59f),
                    new Vector2(-1.04f,0.77f),
                    new Vector2(-0.97f,0.92f),
                    new Vector2(-0.55f,0.57f),
                    new Vector2(-0.22f,0.43f),
                    new Vector2(-0.21f,0.33f),
                    new Vector2(-0.05f,0.26f),
                    new Vector2(0.27f,0.26f),
                    new Vector2(0.97f,0.23f),
                    new Vector2(0.32f,-0.35f),
                    new Vector2(0.92f,-0.36f),
                    new Vector2(0.54f,0.065f),
                    new Vector2(0.73f,0.085f),
                    new Vector2(0.84f,0.29f),
                    new Vector2(0.5f,0.55f),
                    new Vector2(1.29f,-0.37f)
                }){
                    var p=colors[Mathf.FloorToInt((.5f+point.x*.3f)*rt.width)+rt.width*Mathf.FloorToInt((.5f+point.y*.4f)*rt.height)];
                    samples.Add(p.r);samples.Add(p.g);samples.Add(p.b);
                }
            }
            try{
                for(int i=0;i<410&&!trial.complete&&string.IsNullOrEmpty(trial.failure);i++){
                    yield return null;
                    if(trial.frame==15||trial.frame==30||trial.frame==60||trial.frame==75||trial.frame==90||trial.frame==120)Sample();
                }
                Assert.AreEqual(6*22*3,samples.Count);
                Assert.IsTrue(trial.complete,"Stage "+trial.stage+" after "+trial.checks+" checks " +trial.failure);
                Assert.AreEqual(1,trial.changes);
                Assert.AreEqual(360,trial.frame);
                var result=new Snapshot{width=rt.width,height=rt.height,samples=samples.ToArray(),measurements=new int[trial.used],checks=trial.checks,changes=trial.changes};
                result.trial=Hash("Assets/BridgeChecks/Runtime/SpritePressTrial.cs");
                result.capture=Hash("Assets/BridgeChecks/PlayMode/SpritePressChecks.cs");
                Array.Copy(trial.measurements,result.measurements,trial.used);
                Directory.CreateDirectory("Builds/Captures");
                File.WriteAllText("Builds/Captures/sprite-press.json",JsonUtility.ToJson(result));
            }finally{
                camera.targetTexture=null;
                RenderTexture.active=old;
                Object.Destroy(pixels);Object.Destroy(rt);
                if(trial.stamp)Object.Destroy(trial.stamp);
                if(trial.copy)Object.Destroy(trial.copy);
                if(trial.source)Object.Destroy(trial.source);
                if(trial.atlas)Object.Destroy(trial.atlas);
                if(scene.isLoaded)SceneManager.UnloadSceneAsync(scene);
            }
        }
    }
}
#endif
