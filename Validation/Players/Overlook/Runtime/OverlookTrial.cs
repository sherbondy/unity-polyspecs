using UnityEngine;
using UnityEngine.Rendering;
using UnityEngine.SceneManagement;
using PolySpecs.Measurements;

// The observer captures numbers, never expected results. The instrument
// runs unchanged in the macOS player and standalone Lens.
public sealed class OverlookTrial : MonoBehaviour
{
    public Camera lens;
    public OpticsProbe optics;
    public int stage, count, checks;
    public float[] samples = new float[8192];
    public int[] sections = new int[64];
    public bool complete;
    public string failure;
    int frame;
    RenderTexture surface;

    void Note(float value)
    {
        if (!float.IsFinite(value) && string.IsNullOrEmpty(failure)) failure = "non-finite result";
        samples[count++] = value;
    }
    void Note(bool b) => Note(b ? 1f : 0f);
    void Note(Vector3 p) { Note(p.x); Note(p.y); Note(p.z); }
    void Note(Color c) { Note(c.r); Note(c.g); Note(c.b); Note(c.a); }
    void Note(Rect r) { Note(r.x); Note(r.y); Note(r.width); Note(r.height); }
    void Note(Matrix4x4 p) { for (int i=0;i<16;i++) Note(p[i]); }
    void End() => sections[stage++] = count;
    void Check(bool b, string detail)
    {
        checks++;
        if (!b && string.IsNullOrEmpty(failure)) failure = detail;
    }
    void Observe(Camera c)
    {
        Note(c.enabled); Note(c.targetTexture==surface); Note(c.targetTexture==null);
        Note(c.orthographic); Note(c.orthographicSize); Note(c.usePhysicalProperties);
        Note(c.nearClipPlane); Note(c.farClipPlane); Note(c.fieldOfView);
        Note(c.depth); Note(c.depthTextureMode==DepthTextureMode.None);
        Note((int)c.clearFlags); Note(c.backgroundColor);
        Note(c.allowHDR); Note(c.allowMSAA); Note(c.allowDynamicResolution);
        Note(c.targetDisplay); Note((int)c.cameraType); Note((int)c.renderingPath);
        Note(c.rect); Note(c.layerCullSpherical);
        Note(c.cullingMask); Note(c.useOcclusionCulling);
        Note((int)c.transparencySortMode); Note(c.transparencySortAxis);
        Note(c.focalLength); Note((Vector3)c.sensorSize); Note((Vector3)c.lensShift);
        Note((int)c.gateFit); Note((int)c.stereoTargetEye); Note(c.stereoSeparation);
        Note(c.stereoConvergence); Note(c.stereoEnabled);
        Note(c.transform.position); Note(c.transform.forward);
        Note(c.layerCullDistances[7]); Note(c.layerCullDistances[18]);
        End();
    }
    void CycleTargets(Camera c)
    {
        // Restore the screen route by clearing the target after each offscreen view.
        var temporary = new RenderTexture(320,180,16,RenderTextureFormat.ARGB32);
        Check(temporary.Create(), "color attachment");
        c.targetTexture=null;
        c.SetTargetBuffers(temporary.colorBuffer,temporary.depthBuffer);
        Note(c.targetTexture==temporary); Note(c.targetTexture==null);
        Note(c.pixelWidth); Note(c.pixelHeight); Note(c.aspect);
        c.SetTargetBuffers(new[]{surface.colorBuffer},surface.depthBuffer);
        Note(c.targetTexture==surface); Note(c.targetTexture==null);
        Note(c.pixelWidth); Note(c.pixelHeight); Note(c.aspect);
        c.targetTexture=null;
        ObserveRestoredTarget(c);
        temporary.Release();
        End();
    }
    void ObserveRestoredTarget(Camera c)
    {
        c.targetTexture=surface;
        Note(c.targetTexture==surface); Note(c.pixelWidth); Note(c.pixelHeight);
        Note(c.aspect);
    }
    void SortPolicy(Camera c)
    {
        var savedMode=GraphicsSettings.transparencySortMode;
        var savedAxis=GraphicsSettings.transparencySortAxis;
        Note((int)savedMode); Note(savedAxis);
        GraphicsSettings.transparencySortMode=TransparencySortMode.CustomAxis;
        GraphicsSettings.transparencySortAxis=new Vector3(1,-2,0);
        Note((int)GraphicsSettings.transparencySortMode); Note(GraphicsSettings.transparencySortAxis);
        Note((int)c.transparencySortMode); Note(c.transparencySortAxis);
        c.transparencySortMode=TransparencySortMode.Orthographic;
        c.transparencySortAxis=new Vector3(3,0,0);
        Note((int)c.transparencySortMode); Note(c.transparencySortAxis);
        c.ResetTransparencySortSettings();
        Note((int)c.transparencySortMode); Note(c.transparencySortAxis);
        GraphicsSettings.transparencySortMode=savedMode;
        GraphicsSettings.transparencySortAxis=savedAxis;
        End();
    }
    void Start()
    {
        surface = new RenderTexture(960,540,24,RenderTextureFormat.ARGB32);
        lens.targetTexture = surface;
        Check(!lens.enabled && lens.targetTexture == surface, "target");
        var before = Camera.current;
        Camera.SetupCurrent(lens);
        Check(Camera.current == lens, "select camera");
        Camera.SetupCurrent(before);
        Check(Camera.current == before, "restore camera");
        var all = Camera.allCameras;
        Note(all.Length); Note(Camera.allCamerasCount);
        var list = new Camera[3];
        int n=Camera.GetAllCameras(list);
        Note(n); Note(list[0]==Camera.main); Note(Camera.main!=lens);
        End();
        Observe(lens);
        optics.Measure();
        Check(optics.phase==1, "optics");
        for(int i=0;i<optics.results.Count;i++) Note(optics.results[i]);
        End();

        var distances = new float[32];
        distances[7]=7.25f; distances[18]=4;
        lens.layerCullDistances=distances;
        lens.layerCullSpherical=true;
        distances[7]=1;
        var copy=lens.layerCullDistances;
        copy[18]=3;
        Check(lens.layerCullDistances[7]==7.25f && lens.layerCullDistances[18]==4,"layer copies");
        lens.allowHDR=false; lens.allowMSAA=false; lens.allowDynamicResolution=true;
        lens.depthTextureMode=DepthTextureMode.DepthNormals;
        lens.useOcclusionCulling=false;
        lens.stereoSeparation=.045f; lens.stereoConvergence=9;
        lens.stereoTargetEye=StereoTargetEyeMask.Left;
        lens.renderingPath=RenderingPath.Forward;
        lens.transparencySortMode=TransparencySortMode.CustomAxis;
        lens.transparencySortAxis=new Vector3(0,2,-1);
        lens.cullingMask=1<<7;
        Observe(lens);

        var other=new GameObject("Binoculars").AddComponent<Camera>();
        var mount = new GameObject("Mount");
        mount.transform.SetPositionAndRotation(new Vector3(2,-1,0),Quaternion.Euler(0,15,0));
        mount.transform.localScale=new Vector3(.6f,.8f,.4f);
        other.transform.SetParent(mount.transform,false);
        other.transform.localScale=new Vector3(.8f,1.5f,.9f);
        other.enabled=true;
        other.transform.position=new Vector3(-3,1,3);
        other.CopyFrom(lens);
        Observe(other);
        Note(other.transform.parent==mount.transform);
        Note(other.transform.localPosition); Note(other.transform.localScale);
        Note(other.transform.lossyScale);
        Note(other.transform.localEulerAngles);
        Note(other.transform.up);
        End();
        other.ResetTransparencySortSettings();
        Note((int)other.transparencySortMode); Note(other.transparencySortAxis);
        Note((int)lens.transparencySortMode); Note(lens.transparencySortAxis);
        End();
        other.Reset();
        Observe(other);
        Note(other.worldToCameraMatrix);
        Note(other.velocity);
        Note(other.isProcessingRenderRequest);
        Note(other.scene.IsValid()); Note(other.scene.isLoaded);
        End();
        other.scene=gameObject.scene;
        Note(other.scene==gameObject.scene); Note(other.scene.isLoaded);
        other.scene=default;
        Note(other.scene.IsValid());
        End();
        other.enabled=false;
        other.cameraType=CameraType.Reflection;
        Note((int)other.cameraType); Note(other.clearStencilAfterLightingPass);
        other.clearStencilAfterLightingPass=true; Note(other.clearStencilAfterLightingPass);
        Note(other.areVRStereoViewMatricesWithinSingleCullTolerance);
        Note(other.reflectionProbeRendered==null);
        Note((int)other.sceneViewFilterMode);
        other.Reset();
        Note((int)other.cameraType); Note(other.clearStencilAfterLightingPass);
        End();
        SortPolicy(other);
        CycleTargets(other);
        Destroy(other.gameObject);
        Destroy(mount);
        var commands = new CommandBuffer { name="Reticle" };
        lens.AddCommandBuffer(CameraEvent.BeforeImageEffects, commands);
        var attached=lens.GetCommandBuffers(CameraEvent.BeforeImageEffects);
        Note(attached.Length); Note(lens.commandBufferCount);
        lens.RemoveCommandBuffer(CameraEvent.BeforeImageEffects, commands);
        Note(lens.GetCommandBuffers(CameraEvent.BeforeImageEffects).Length);
        Note(lens.commandBufferCount);
        commands.Release();
        End();
        lens.Reset();
        lens.enabled=false;
        lens.targetTexture=surface;
        lens.transform.localScale=Vector3.one;
        lens.transform.SetPositionAndRotation(new Vector3(0,1,-4),Quaternion.identity);
        lens.fieldOfView=63;
        lens.aspect=16f/9;
        Time.captureFramerate=60;
    }
    void LateUpdate()
    {
        if (complete || !string.IsNullOrEmpty(failure)) return;
        frame++;
        // Each sample is taken before the automatic render. Enabled
        // cameras, explicit renders and missed frames are interleaved.
        lens.transform.position = new Vector3(frame*.125f,1,-4);
        lens.fieldOfView=60+frame;
        if(frame==1) {
            lens.depthTextureMode=DepthTextureMode.MotionVectors;
            lens.enabled=true;
        }
        if(frame==7) lens.enabled=false;
        if(frame>=7 && frame<=10 && frame!=9) lens.Render();
        if(frame==11) lens.enabled=true;
        if(frame>=3){
            Note(lens.velocity*Time.deltaTime);
            Note(lens.previousViewProjectionMatrix);
        }
        Note(lens.WorldToViewportPoint(new Vector3(0,1,3)));
        Note(lens.projectionMatrix*lens.worldToCameraMatrix);
        End();
        if(frame<14) return;
        complete=true;
    }
    void OnDestroy()
    {
        if (surface!=null) surface.Release();
    }
}
