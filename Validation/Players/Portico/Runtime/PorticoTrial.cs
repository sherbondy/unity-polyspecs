using System;
using UnityEngine;
using UnityEngine.Rendering;
// One script drives both players. It records observations before the
// external verifier reads either result.
[DefaultExecutionOrder(28000)]
public sealed class PorticoTrial : MonoBehaviour
{
    public int count, stage, checks;
    public int[] sections = new int[12];
    public float[] samples = new float[4096];
    public string failure;
    public bool complete;
    void Check(bool success, string reason)
    {
        checks++;
        if (!success && string.IsNullOrEmpty(failure)) failure = reason;
    }

    void Note(float x)
    {
        if (!float.IsFinite(x)) failure = "Nonfinite measurement";
        samples[count++] = x;
    }

    void Note(bool b) => Note(b ? 1f : 0f);
    void Note(Vector2 v) { Note(v.x); Note(v.y); }
    void Note(Vector3 v) { Note(v.x); Note(v.y); Note(v.z); }
    void Note(Quaternion v) { Note(v.x); Note(v.y); Note(v.z); Note(v.w); }
    void Note(Rect v) { Note(v.x); Note(v.y); Note(v.width); Note(v.height); }
    void End() => sections[stage++] = count;

    public MeshRenderer near, far, leaf;
    public LODGroup group;
    LODGroup copy;
    int step;

    void Inspect(Renderer r, LODGroup owner, GameObject marker)
    {
        Note(r.enabled);
        Note(r.forceRenderingOff);
        Note(r.isLOD0);
        var meshRenderer = (MeshRenderer)r;
        Note(meshRenderer.subMeshStartIndex);
        Note(meshRenderer.GetShaderUserValue());
        Note(r.lodGroupMask);
        Note(r.LODGroup == owner);
        Note(r.LODGroup == null);
        Note(r.forceMeshLod);
        Note(r.meshLodSelectionBias);
        Note(r.rendererPriority);
        Note(r.staticShadowCaster);
        Note((int)r.motionVectorGenerationMode);
        Note(r.lightProbeProxyVolumeOverride == marker);
        Note(r.lightProbeProxyVolumeOverride == null);
    }

    void Record(Mesh m)
    {
        Note(m.lodCount);
        Note(m.lodSelectionCurve.lodSlope);
        Note(m.lodSelectionCurve.lodBias);
        Note(m.lodSelectionCurve.IsValid());
        var levels = m.GetLods(0);
        Note(levels.Length);
        for (int i = 0; i < levels.Length; ++i)
        {
            var range = m.GetLod(0, i);
            var triangles = m.GetTriangles(0, i, true);
            Check(range.indexCount == triangles.Length, "Level index count");
            Note(levels[i].indexStart);
            Note(range.indexCount);
            Note(m.GetIndexStart(0,i));
            Note(m.GetIndexCount(0,i));
            foreach (var vertex in triangles) Note(vertex);
        }
    }

    void Update()
    {
        if (complete) return;
        var mesh = near.GetComponent<MeshFilter>().sharedMesh;
        switch (step++)
        {
            case 0:
                Check(mesh.lodCount == 3, "Missing authored mesh levels");
                Record(mesh);
                break;
            case 1:
                leaf.forceMeshLod = 2;
                near.forceMeshLod = -1;
                far.forceRenderingOff = false;
                break;
            case 2:
                near.forceRenderingOff = true;
                Check(near.enabled, "Visibility changed enabled");
                far.enabled = false;
                break;
            case 3:
                near.SetShaderUserValue(2401U);
                near.rendererPriority = -12;
                near.meshLodSelectionBias = -1.25f;
                near.staticShadowCaster = true;
                near.motionVectorGenerationMode = MotionVectorGenerationMode.Camera;
                near.lightProbeProxyVolumeOverride = leaf.gameObject;
                far.enabled = true;
                far.forceMeshLod = 6;
                break;
            case 4:
                near.forceRenderingOff = false;
                near.lightProbeProxyVolumeOverride = null;
                leaf.forceMeshLod = -1;
                break;
            case 5:
                group.SetLODs(new[] { new LOD(.2f, new Renderer[] { far }) });
                break;
            case 6:
                group.SetLODs(new[] {
                    new LOD(.5f, new Renderer[] { leaf }),
                    new LOD(.2f, new Renderer[] { leaf, near }),
                    new LOD(.1f, new Renderer[] { far })
                });
                break;
            case 7:
                group.enabled = false;
                break;
            case 8:
                copy = Instantiate(group);
                copy.transform.localPosition = Vector3.up * 3;
                var renderers = copy.GetComponentsInChildren<MeshRenderer>();
                Note(renderers.Length);
                foreach (var r in renderers) Inspect(r, copy, renderers[0].gameObject);
                break;
            case 9:
                mesh.SetLod(0, 1, new MeshLodRange { indexStart = 0, indexCount = 3 });
                Record(mesh);
                break;
            case 10:
                group.globalIlluminationLOD = 2;
                group.enabled = true;
                group.ForceLOD(1);
                break;
            case 11:
                group.SetLODs(new[] {
                    new LOD(.2f, new Renderer[] { far }),
                    new LOD(.08f, new Renderer[] { near })
                });
                group.globalIlluminationLOD = -1;
                group.ForceLOD(-1);
                Destroy(copy.gameObject);
                complete = true;
                break;
        }
        Note(group.enabled); Note(group.lodCount); Note(group.globalIlluminationLOD);
        Inspect(near, group, leaf.gameObject);
        Inspect(far, group, near.gameObject);
        Inspect(leaf, group, near.gameObject);
        Check(mesh == far.GetComponent<MeshFilter>().sharedMesh, "Shared filter identity");
        End();
    }
}
