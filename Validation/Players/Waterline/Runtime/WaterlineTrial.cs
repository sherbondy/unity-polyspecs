using UnityEngine;
using UnityEngine.Rendering;
using UnityEngine.Rendering.Universal;

// The same camera path drives the original planar-reflections component
// and observes its documented callback. No projection or target data is
// written to the reflection camera by this test.
public sealed class WaterlineTrial : MonoBehaviour
{
    public Camera source;
    public Transform plane;
    public PlanarReflections water;
    public int checks,stage,count;
    public float[] samples=new float[4096];
    public int[] sections=new int[32];
    public bool complete;
    public string failure;
    int frame,reflections;
    bool drawing;
    RenderTexture surface,reflected;

    void Check(bool b,string text){
        checks++;
        if(!b && string.IsNullOrEmpty(failure))failure=text;
    }
    void Record(float x){
        if(!float.IsFinite(x)&&string.IsNullOrEmpty(failure))failure="non-finite sample";
        samples[count++]=x;
    }
    void Record(bool b)=>Record(b?1f:0f);
    void Record(Vector3 p){Record(p.x);Record(p.y);Record(p.z);}
    void Record(Matrix4x4 m){for(int i=0;i<16;i++)Record(m[i]);}
    void End()=>sections[stage++]=count;

    static readonly Vector3 signal=new Vector3(0,1.5f,3);
    static readonly Vector3 submerged=new Vector3(-1.4f,-1.2f,3);
    static readonly Vector3 distant=new Vector3(1.4f,1.5f,3);
    Texture2D probe;
    Vector3 atSignal,atSubmerged,atDistant;
    void ReadSignal(Vector3 uv)
    {
        float x=Mathf.Floor(uv.x*reflected.width);
        float y=Mathf.Floor(uv.y*reflected.height);
        Check(uv.z>0&&x>=0&&x<reflected.width&&y>=0&&y<reflected.height,"sample position");
        if(!string.IsNullOrEmpty(failure))return;
        probe.ReadPixels(new Rect(x,y,1,1),0,0,false);
        Color pixel=probe.GetPixel(0,0);
        Record(pixel.r);Record(pixel.g);Record(pixel.b);
    }
    void Probe()
    {
        RenderTexture previous=RenderTexture.active;
        try {
            RenderTexture.active=reflected;
            ReadSignal(atSignal);
            ReadSignal(atSubmerged);
            ReadSignal(atDistant);
        }
        finally { RenderTexture.active=previous; }
    }
    void OnEnable()=>PlanarReflections.BeginPlanarReflections+=OnReflection;
    void OnDisable()=>PlanarReflections.BeginPlanarReflections-=OnReflection;
    void Start(){
        // The component allocates one shared texture from the first draw.
        // Keep the automatic display from choosing its device-dependent size.
        Camera.main.enabled=false;
        surface=new RenderTexture(576,324,24,RenderTextureFormat.ARGB32);
        source.targetTexture=surface;
        probe=new Texture2D(1,1,TextureFormat.RGBA32,false,true);
        Check(surface.Create(),"source");
    }
    void OnReflection(ScriptableRenderContext context,Camera mirrored){
        if(!drawing)return;
        reflections++;
        reflected=mirrored.targetTexture;
        Check(reflected && reflected!=surface,"reflection target");
        atSignal=mirrored.WorldToViewportPoint(signal);
        atSubmerged=mirrored.WorldToViewportPoint(submerged);
        atDistant=mirrored.WorldToViewportPoint(distant);
        Record(mirrored.transform.position);Record(mirrored.transform.forward);
        Record(mirrored.worldToCameraMatrix);Record(mirrored.projectionMatrix);
        Record(mirrored.cullingMatrix);
        Record(mirrored.WorldToViewportPoint(new Vector3(0,1,3)));
        Record(mirrored.WorldToViewportPoint(new Vector3(-1,-1,4)));
        Record(mirrored.nearClipPlane);Record(mirrored.farClipPlane);
        Record(mirrored.allowHDR);Record(mirrored.allowMSAA);
        Record((int)mirrored.cameraType);Record(mirrored.cullingMask);
        Record(mirrored.useOcclusionCulling);Record(mirrored.enabled);
        Record(reflected.width);Record(reflected.height);
        Record(GL.invertCulling);Record(RenderSettings.fog);
        Record(QualitySettings.lodBias);Record(QualitySettings.maximumLODLevel);
        Record(mirrored.GetUniversalAdditionalCameraData().renderShadows);
        End();
    }
    public CloudManager manager;
    public SkyboxSystem sky;
    public CloudRenderer billows;
    public Mesh stamp;
    public Material groupInk;
    void SampleStamp(Vector3 world,Color expected)
    {
        Vector3 pixel=source.WorldToScreenPoint(world);
        probe.ReadPixels(new Rect(Mathf.Floor(pixel.x),Mathf.Floor(pixel.y),1,1),0,0,false);
        Color c=probe.GetPixel(0,0);
        Record(c.r);Record(c.g);Record(c.b);
        Check(Mathf.Abs(c.r-expected.r)<=.005f&&Mathf.Abs(c.g-expected.g)<=.005f&&Mathf.Abs(c.b-expected.b)<=.005f,
            "pixel "+world+" expected "+expected+" got "+c);
    }

    void ReadParticles(ParticleSystem particles)
    {
        Record(particles.particleCount);
        Record(particles.isPlaying); Record(particles.isPaused);
        Record(particles.isStopped); Record(particles.isEmitting);
        Record(particles.IsAlive(false));
        var buffer=new ParticleSystem.Particle[4];
        int copied=particles.GetParticles(buffer,4);
        Record(copied);
        Record(copied>0?buffer[0].remainingLifetime:0f);
        Record(copied>0?buffer[0].randomSeed:0u);
    }

    // A stopped buffer is drawable. Restore a captured set both while
    // stopped and while paused, including its per-particle trail slots.
    void RestoreParticles(ParticleSystem particles)
    {
        var trails=particles.trails;
        trails.enabled=true;
        particles.Play(false);
        particles.Pause(false);
        var data=new ParticleSystem.Particle[4];
        var p=new ParticleSystem.Particle{
            position=Vector3.one,velocity=Vector3.right,
            startSize=1,startColor=Color.white,startLifetime=2,
            remainingLifetime=1,randomSeed=501
        };
        particles.SetParticles(new[]{p},1);
        particles.Simulate(.05f,false,false,false);
        int saved=particles.GetParticles(data);
        var state=particles.GetTrails();
        ReadParticles(particles);
        particles.Clear(false);
        ReadParticles(particles);
        particles.SetParticlesAndTrails(data,state,saved,0);
        ReadParticles(particles);
        particles.Play(false);
        particles.Pause(false);
        particles.SetParticlesAndTrails(data,state,saved,0);
        ReadParticles(particles);
        particles.Stop(false,ParticleSystemStopBehavior.StopEmittingAndClear);
        ReadParticles(particles);
        particles.SetParticlesAndTrails(data,state,saved,0);
        ReadParticles(particles);
        particles.Clear(false);
        var main=particles.main;
        main.loop=false;
        main.duration=2f;
        trails.minVertexDistance=.04f;
        particles.Play(false);
        particles.Pause(false);
        var burst=new ParticleSystem.EmitParams{
            startColor=Color.white,position=Vector3.up,velocity=Vector3.right,
            startLifetime=1f,startSize=.2f,randomSeed=9
        };
        particles.Emit(burst,1);
        ReadParticles(particles);
        for(int i=0;i<5;i++)particles.Simulate(.05f,false,false,false);
        saved=particles.GetParticles(data);
        state=particles.GetTrails();
        ReadParticles(particles);
        for(int i=0;i<3;i++)particles.Simulate(.05f,false,false,false);
        particles.SetParticlesAndTrails(data,state,saved);
        for(int i=0;i<4;i++)particles.Simulate(.05f,false,false,false);
        particles.Clear(false);
        ReadParticles(particles);
        particles.SetParticlesAndTrails(data,state,saved,0);
        ReadParticles(particles);
        particles.Play(false);
        particles.Pause(false);
        particles.SetParticlesAndTrails(data,state,saved,0);
        ReadParticles(particles);
        // Exercise both looping and one-shot clocks, a manual emission
        // and a copied buffer. In each case query state after clearing.
        for(int mode=0;mode<4;mode++){
            particles.Stop(false,ParticleSystemStopBehavior.StopEmittingAndClear);
            main.loop=(mode&1)!=0;
            particles.Play(false);
            particles.Pause(false);
            if((mode&2)!=0)particles.Emit(burst,1);
            else particles.SetParticles(new[]{p},1);
            particles.Simulate(.05f,false,false,false);
            ReadParticles(particles);
            particles.Clear(false);
            ReadParticles(particles);
        }
    }
    void Sky(int step)
    {
        // Move the source camera to a separate part of the scene and
        // let the three original components submit and reset their draws.
        if(step==0){
            water.enabled=false;
            RenderSettings.fog=false;
            source.orthographic=true;
            source.orthographicSize=3;
            sky.gameObject.SetActive(true);
            manager.gameObject.SetActive(true);
            billows.gameObject.SetActive(true);
        }
        bool groups=(step&1)==0;
        bool bank=(step&2)==0;
        bool formation=(step&4)==0;
        var o=new Vector3((step-4)*.1f,10,-3);
        source.transform.SetPositionAndRotation(o,Quaternion.identity);
        source.cullingMask=(groups?1<<8:0)|(bank?1<<10:0)|(formation?1<<11:0);
        var puff=new ParticleSystem.Particle{
            position=new Vector3(0,12,4),startSize3D=Vector3.one*1.6f,
            startColor=Color.white,startLifetime=2,remainingLifetime=1,randomSeed=(uint)(100+step)
        };
        ReadParticles(billows.ps);
        billows.ps.SetParticles(new[]{puff},1);
        Vector3 Loc(int n)=>new Vector3(2*n,9,2);
        Matrix4x4 At(int n)=>Matrix4x4.TRS(Loc(n),Quaternion.identity,Vector3.one*.85f);
        var row=new[]{At(-1),At(0),At(1)};
        int style=step%4;
        switch(style){
            case 0: Graphics.DrawMeshInstanced(stamp,0,groupInk,row,2,null,ShadowCastingMode.Off,false,11,source);break;
            case 1: Graphics.DrawMeshInstanced(stamp,0,groupInk,new System.Collections.Generic.List<Matrix4x4>(row),null,ShadowCastingMode.Off,false,11,source);break;
            case 2: Graphics.RenderMeshInstanced(new RenderParams(groupInk){layer=11,camera=source},stamp,0,row,2,1);break;
            default:
                Graphics.DrawMesh(stamp,Loc(0),Quaternion.identity,groupInk,11,source);
                break;
        }
        source.Render();
        Record(source.cullingMask);
        Record(manager.transform.position);Record(manager.transform.localScale);
        Record(sky.transform.position);Record(sky.transform.localScale);
        Record(SkyboxSystem.SkyboxScale);Record(Shader.GetGlobalFloat("_BA_SkyboxRatio"));
        Record(Shader.GetGlobalMatrix("_BA_SkyboxMatrix"));
        Record(billows.ps.particleCount);
        Check(sky.transform.localScale==Vector3.one&&sky.transform.position==Vector3.zero,"camera cleanup");
        Check(manager.transform.position==o*.5f&&manager.transform.localScale==Vector3.one*.5f,"cloud transform");
        Check(SkyboxSystem.SkyboxScale==.5f&&billows.ps.particleCount==1,"particle setup");
        var previous=RenderTexture.active;
        try{
            RenderTexture.active=surface;
            SampleStamp((o+new Vector3(-5,12,4))*.5f,groups?Color.magenta:Color.black);
            SampleStamp((o+new Vector3(5,12,4))*.5f,groups?Color.magenta:Color.black);
            SampleStamp((o+puff.position)*.5f,bank?Color.cyan:Color.black);
            SampleStamp(Loc(-1),formation&&style<=1?Color.yellow:Color.black);
            SampleStamp(Loc(0),formation?Color.yellow:Color.black);
            SampleStamp(Loc(1),formation&&(style==1||style==2)?Color.yellow:Color.black);
            SampleStamp(new Vector3(-4,10,2),Color.black);
        }finally{RenderTexture.active=previous;}
        ReadParticles(billows.ps);
        if(step==7)RestoreParticles(billows.ps);
        End();
        if(step==7)complete=true;
    }

    void LateUpdate(){
        if(complete||!string.IsNullOrEmpty(failure))return;
        frame++;
        if(frame<5)return;
        // Independently submit a real camera. The Editor game window and
        // automatic display draws are excluded from the reference count.
        int step=frame-5;
        if(step>=8){Sky(step-8);return;}
        source.transform.SetPositionAndRotation(new Vector3(-1+step*.25f,1.5f+.04f*step,-3),Quaternion.Euler(9+step,-12+step*3,0));
        source.fieldOfView=50+step*2;
        plane.localPosition=Vector3.up*(.05f*step);
        plane.localRotation=Quaternion.Euler(step>=4?4:0,0,step>=6?-2:0);
        water.m_settings.m_Shadows=step%2==0;
        var before=reflections;
        var oldBias=QualitySettings.lodBias;
        var oldLevel=QualitySettings.maximumLODLevel;
        var fog=RenderSettings.fog;
        var winding=GL.invertCulling;
        drawing=true;
        source.Render();
        drawing=false;
        Check(reflections==before+1,"callback count");
        Check(GL.invertCulling==winding&&RenderSettings.fog==fog,"global state");
        Check(QualitySettings.lodBias==oldBias&&QualitySettings.maximumLODLevel==oldLevel,"quality");
        Check(Shader.GetGlobalTexture("_PlanarReflectionTexture")==reflected,"global texture");
        Check(source.targetTexture==surface,"camera target");
        Record(source.transform.position);Record(source.transform.forward);
        Record(source.worldToCameraMatrix);Record(source.projectionMatrix);
        Record(source.pixelWidth);Record(source.pixelHeight);
        Probe();
        Record(reflections);Record(QualitySettings.lodBias);Record(QualitySettings.maximumLODLevel);
        End();
    }
    void OnDestroy(){
        if(surface)surface.Release();
        if(probe)Destroy(probe);
    }
}
