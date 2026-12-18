#if UNITY_EDITOR
using System;
using System.Collections;
using System.IO;
using NUnit.Framework;
using UnityEngine;
using UnityEngine.TestTools;
using UnityEngine.UI;
using UnityEngine.InputSystem;
using UnityEngine.InputSystem.EnhancedTouch;
using Contact=UnityEngine.InputSystem.EnhancedTouch.Touch;
using UnityEngine.XR.Interaction.Toolkit.Locomotion.Comfort;
using PS=UnityEngine.ParticleSystem;
using Object=UnityEngine.Object;

namespace PolySpecs.Measurements
{
    // Run separately with the development-only loopback host from
    // LiveSurfaceTrials.cs. The reply travels back from the native pass.
    public sealed class LiveSurfaceChecks
    {
        static readonly Type Player=Type.GetType("PolySpecs.Editor.PlayToLens, PolySpecs.Editor");
        static T Read<T>(string key)=>(T)Player.GetProperty(key).GetValue(null);
        static int Epoch=>Read<int>("Epoch");
        static void Snapshot()=>Player.GetMethod("Resync").Invoke(null,null);
        bool? oldTouch;
        InputAction any;
        int began,moved,ended,canceled;
        void Down(Finger f){if(f.screen.name=="PolySpecsTouchscreen")began++;}
        void Move(Finger f){if(f.screen.name=="PolySpecsTouchscreen")moved++;}
        void Up(Finger f)
        {
            if(f.screen.name!="PolySpecsTouchscreen")return;
            if(f.currentTouch.phase==UnityEngine.InputSystem.TouchPhase.Canceled)canceled++;
            else ended++;
        }
        void CheckPoint(int count,int index=0,float x=0,float y=0)
        {
            var screen=Touchscreen.current;
            Assert.NotNull(screen);
            Assert.AreEqual("PolySpecsTouchscreen",screen.name);
            int active=0;
            foreach(var t in screen.touches)if(t.isInProgress)active++;
            string info=$"virtual {Read<int>("TouchCount")} held, {active} active, {screen.touches[0].phase.ReadValue()}, device enabled {screen.enabled}, events {began}/{moved}/{ended}/{canceled}, focus {Application.isFocused}, batch {Application.isBatchMode}, mode {InputSystem.settings.updateMode}";
            Assert.AreEqual(count,Read<int>("TouchCount"),"Relay to Editor - "+info);
            Assert.AreEqual(count,active,"Input System - "+info);
            Assert.AreEqual(count>0,any.IsPressed(),"Touch action - "+info);
            if(count==0)return;
            var control=screen.touches[index];
            Assert.That(control.press.isPressed);
            Assert.That(control.position.ReadValue().x,Is.EqualTo(x*Screen.width).Within(.001f));
            Assert.That(control.position.ReadValue().y,Is.EqualTo(y*Screen.height).Within(.001f));
        }
        GameObject card,source,eye,palm,canvas,mask;
        PS paper;
        Mesh fold;
        Material paperInk;
        Image graphic;
        Sprite first,frame,unseen;
        Texture2D original,replacement,large;
        Material paint,ink;

        static Texture2D Map(int size)
        {
            var image=new Texture2D(size,size,TextureFormat.RGBA32,false,true){name="Live data "+size};
            var colors=new Color[size*size];
            for(int i=0;i<colors.Length;i++)colors[i]=new Color(.42f,.65f,.96f,1);
            image.SetPixels(colors);image.Apply();
            return image;
        }

        [TearDown] public void Close()
        {
            if(oldTouch.HasValue){
                any?.Dispose();
                Contact.onFingerDown-=Down;Contact.onFingerMove-=Move;Contact.onFingerUp-=Up;
                EnhancedTouchSupport.Disable();
                Player.GetProperty("TouchInput").SetValue(null,oldTouch.Value);
            }
            foreach(var o in new Object[]{card,source,eye,palm,canvas,mask,paper?paper.gameObject:null,fold,paperInk,first,frame,unseen,paint,ink,original,replacement,large})if(o)Object.Destroy(o);
        }

        IEnumerator Verify(int step)
        {
            var end=Time.realtimeSinceStartup+18;
            string token=step.ToString();
            while(LensBridge.Read("finish.ack")!=token){
                Assert.Less(Time.realtimeSinceStartup,end,"No native pass acknowledgement for step "+step+
                    ", "+Read<string>("Status")+" (last reply "+LensBridge.Read("finish.progress")+")");
                LensBridge.Send("finish.check",step+" "+LiveObjectIds.Get(step>=17?mask:step>=14?paper.gameObject:step>=8?graphic.gameObject:step>=6?palm:card));
                yield return new WaitForSecondsRealtime(.16f);
            }
            yield return new WaitForSecondsRealtime(.25f);
        }

        [UnityTest] public IEnumerator LoopbackMaterialAndLight()
        {
            if(Player==null||!Read<bool>("Enabled")||Read<bool>("WiFi")||Read<string>("Endpoint")!="ws://127.0.0.1:7568")
                Assert.Ignore("Start the private LiveSurfaceTrials host on loopback first.");
            oldTouch=Read<bool>("TouchInput");
            Player.GetProperty("TouchInput").SetValue(null,true);
            EnhancedTouchSupport.Enable();
            any=new InputAction("any touch",InputActionType.Button,"<Touchscreen>/touch*/press");
            any.Enable();
            Contact.onFingerDown+=Down;Contact.onFingerMove+=Move;Contact.onFingerUp+=Up;
            eye=new GameObject("Live chart eye");
            var camera=eye.AddComponent<Camera>();camera.tag="MainCamera";camera.transform.position=Vector3.back*2;
            card=GameObject.CreatePrimitive(PrimitiveType.Quad);
            card.name="Interactive surface";
            var renderer=card.GetComponent<MeshRenderer>();
            paint=new Material(Shader.Find("Universal Render Pipeline/Lit")){name="Live paint",color=new Color(.2f,.6f,.8f,1)};
            original=Map(8);replacement=Map(12);
            paint.SetTexture("_BumpMap",original);paint.EnableKeyword("_NORMALMAP");
            paint.SetFloat("_Smoothness",.18f);paint.SetFloat("_BumpScale",1);
            paint.EnableKeyword("_EMISSION");paint.SetColor("_EmissionColor",new Color(.07f,.1f,.22f));
            renderer.sharedMaterial=paint;
            var block=new MaterialPropertyBlock();
            block.SetFloat("_BumpScale",.37f);
            renderer.SetPropertyBlock(block);
            source=new GameObject("Moving light");
            var lamp=source.AddComponent<Light>();
            lamp.type=LightType.Directional;lamp.intensity=.7f;
            source.transform.position=Vector3.back;
            palm=GameObject.CreatePrimitive(PrimitiveType.Quad);
            palm.name="Live hand";
            palm.transform.position=Vector3.right;
            var hand=palm.GetComponent<MeshRenderer>();
            ink=new Material(Shader.Find("PolySpecs/Hand Highlights"));
            ink.SetTexture("_CombinedFingerIndexHighlightMask",Texture2D.blackTexture);
            ink.SetColor("_ThumbColor",new Color(.14f,.74f,.82f,1));
            ink.SetFloat("_FadeSize",0);
            hand.sharedMaterial=ink;
            canvas=new GameObject("Control",typeof(RectTransform),typeof(Canvas));
            canvas.GetComponent<Canvas>().renderMode=RenderMode.WorldSpace;
            canvas.transform.localScale=Vector3.one*.005f;
            graphic=new GameObject("Live image",typeof(RectTransform),typeof(Image)).GetComponent<Image>();
            graphic.rectTransform.SetParent(canvas.transform,false);
            graphic.rectTransform.sizeDelta=new Vector2(36,28);
            first=Sprite.Create(original,new Rect(0,0,8,8),new Vector2(.5f,.5f),100,0,SpriteMeshType.FullRect);
            frame=Sprite.Create(replacement,new Rect(0,0,12,12),new Vector2(.5f,.5f),100,0,
                SpriteMeshType.FullRect,Vector4.one*2);
            graphic.sprite=first;graphic.type=Image.Type.Filled;
            var button=graphic.gameObject.AddComponent<Button>();
            button.transition=Selectable.Transition.SpriteSwap;
            button.targetGraphic=graphic;
            button.spriteState=new SpriteState{disabledSprite=frame};
            fold=Checks.ConfettiSetup.Fold();
            paperInk=new Material(Shader.Find("Universal Render Pipeline/Unlit"));
            paper=Checks.ConfettiSetup.Emitter("Live folded paper",fold,paperInk);
            paper.Simulate(0,false,true,false);
            mask=GameObject.CreatePrimitive(PrimitiveType.Quad);
            mask.name="Live comfort";
            mask.GetComponent<MeshRenderer>().sharedMaterial=paperInk;
            mask.transform.SetParent(eye.transform,false);
            mask.transform.localPosition=Vector3.forward*.2f;
            var comfort=mask.AddComponent<TunnelingVignetteController>();
            var request=new LocomotionVignetteProvider{enabled=true,overrideDefaultParameters=true,
                overrideParameters=new VignetteParameters{easeInTime=0,easeOutTime=0,apertureSize=.67f,
                    vignetteColorBlend=new Color(.2f,.41f,.85f,1)}};
            Snapshot();
            yield return Verify(1);
            int before=Epoch;
            block.Clear();block.SetFloat("_Smoothness",.83f);block.SetFloat("_OcclusionStrength",.72f);
            block.SetColor("_EmissionColor",new Color(.62f,.25f,.5f,1));
            renderer.SetPropertyBlock(block,0);
            lamp.type=LightType.Spot;lamp.range=5;lamp.spotAngle=62;lamp.innerSpotAngle=22;lamp.intensity=2;
            yield return Verify(2);
            renderer.SetPropertyBlock(null,0);
            paint.SetFloat("_Smoothness",.55f);
            paint.SetColor("_BaseColor",new Color(.84f,.25f,.4f,1));
            lamp.type=LightType.Point;lamp.range=4;
            yield return Verify(3);
            int values=Epoch;
            int frames=Read<int>("Sequence");
            Assert.AreEqual(before,values,"A scalar or light edit restarted the scene");
            Assert.GreaterOrEqual(frames,2);
            paint.SetTexture("_BumpMap",replacement);
            yield return Verify(4);
            int texture=Epoch;
            Assert.AreEqual(values+1,texture,"The new map should require one asset snapshot");
            paint.DisableKeyword("_NORMALMAP");
            renderer.SetPropertyBlock(null);
            yield return Verify(5);
            Assert.AreEqual(texture+1,Epoch,"The attribute layout changed");
            int skin=Epoch;
            block.Clear();block.SetFloat("_FadeSize",.077f);block.SetFloat("_FadeStart",.141f);
            block.SetVector("_FadeCenter",new Vector4(-.07f,.13f,.07f,0));
            block.SetVector("_FadeScale",new Vector4(.81f,2.3f,1,0));
            block.SetFloat("_NoiseStrength",.31f);block.SetFloat("_NoiseScale",177f);
            block.SetFloat("_EdgeHighlightPower",4.15f);
            block.SetColor("_ThumbColor",new Color(.86f,.55f,.07f,1));
            block.SetColor("_FingerColor_1",new Color(.33f,.73f,.25f,.8f));
            hand.SetPropertyBlock(block);
            yield return Verify(6);
            hand.SetPropertyBlock(null);
            ink.SetColor("_FingerColor_1",new Color(.73f,.76f,.4f,1));
            yield return Verify(7);
            Assert.AreEqual(skin,Epoch,"A wrist fade or finger color restarted the scene");
            graphic.fillAmount=.625f;
            yield return Verify(8);
            graphic.fillAmount=0;
            yield return Verify(9);
            button.interactable=false;
            graphic.type=Image.Type.Tiled;
            yield return Verify(10);
            graphic.type=Image.Type.Sliced;
            graphic.fillCenter=false;
            yield return Verify(11);
            button.interactable=true;
            graphic.type=Image.Type.Simple;
            yield return Verify(12);
            Assert.AreEqual(skin,Epoch,"An image control delta restarted the scene");
            int known=Read<int>("Sequence");
            large=Map(16);
            unseen=Sprite.Create(large,new Rect(0,0,16,16),Vector2.one*.5f,100,0,SpriteMeshType.FullRect);
            graphic.sprite=unseen;
            yield return Verify(13);
            Assert.AreEqual(skin+1,Epoch,"A new sprite requires one snapshot");
            int updated=Epoch;
            int imageFrame=Read<int>("Sequence");
            paper.Emit(new PS.EmitParams{velocity=Vector3.zero,position=Vector3.zero,
                rotation3D=new Vector3(90,0,0),startSize3D=new Vector3(.4f,.2f,.6f)},1);
            paper.Simulate(.01f,false,false,false);
            yield return Verify(14);
            var particles=new PS.Particle[1];
            Assert.AreEqual(1,paper.GetParticles(particles));
            particles[0].position=new Vector3(.15f,.2f,.1f);
            particles[0].startSize3D=new Vector3(.2f,.5f,.36f);
            particles[0].rotation3D=new Vector3(0,90,0);
            paper.SetParticles(particles);
            yield return Verify(15);
            paper.Clear();
            yield return Verify(16);
            comfort.BeginTunnelingVignette(request);
            yield return Verify(17);
            request.overrideParameters.vignetteColorBlend=new Color(.2f,.81f,.23f,1);
            yield return Verify(18);
            request.overrideParameters.apertureSize=.45f;
            yield return Verify(19);
            comfort.EndTunnelingVignette(request);
            yield return Verify(20);
            Assert.AreEqual(updated,Epoch,"A particle or comfort delta restarted the scene");
            int effects=Read<int>("Sequence")-imageFrame;
            Assert.GreaterOrEqual(effects,7);
            yield return Verify(21);CheckPoint(1,0,.25f,.6f);
            yield return Verify(22);CheckPoint(2,1,.65f,.2f);
            yield return Verify(23);CheckPoint(2,1,.7f,.25f);
            yield return Verify(24);CheckPoint(1,1,.7f,.25f);
            yield return Verify(25);CheckPoint(0);
            yield return Verify(26);CheckPoint(2,0,.4f,.5f);CheckPoint(2,1,.6f,.5f);
            yield return Verify(27);CheckPoint(0);
            Assert.AreEqual(4,began);Assert.AreEqual(1,moved);Assert.AreEqual(1,ended);Assert.AreEqual(3,canceled);
            Assert.AreEqual(updated,Epoch,"Input restarted the scene");
            File.WriteAllText("Builds/live-surface-check.json",JsonUtility.ToJson(new Result{
                contactDown=began,contactMove=moved,contactUp=ended,contactCanceled=canceled,
                changedFrames=frames+known+effects,unnecessaryRestarts=values-before+Epoch-skin-1,assetSnapshots=Epoch-values
            },true));
        }
        [Serializable] sealed class Result
        {
            public string unity=Application.unityVersion;
            public int changedFrames,unnecessaryRestarts,assetSnapshots,acknowledged=27;
            public int contactDown,contactMove,contactUp,contactCanceled;
        }
    }
}
#endif
