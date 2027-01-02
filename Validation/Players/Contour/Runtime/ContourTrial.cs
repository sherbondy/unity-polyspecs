using UnityEngine;

[DefaultExecutionOrder(28000)]
public sealed class ContourTrial : MonoBehaviour
{
    public int count, stage, checks;
    public int[] sections = new int[8];
    public float[] samples = new float[256];
    public string failure;
    public bool complete;
    Terrain tile;
    TerrainData data;

    void Check(bool success, string reason)
    {
        checks++;
        samples[count++] = success ? 1f : 0f;
        if (!success && string.IsNullOrEmpty(failure)) failure = reason;
    }

    void Record()
    {
        var extents = data.GetPatchMinMaxHeights();
        var errors = data.GetMaximumHeightError();
        foreach (var p in extents)
        {
            samples[count++] = p.min;
            samples[count++] = p.max;
        }
        foreach (float e in errors) samples[count++] = float.IsPositiveInfinity(e) ? -1f : e;
    }

    void Update()
    {
        if (complete) return;
        if (stage == 0)
        {
            data = new TerrainData { heightmapResolution = 65, size = new Vector3(8, 4, 8) };
            tile = Terrain.CreateTerrainGameObject(data).GetComponent<Terrain>();
            Check(tile.terrainData == data, "Data association");
            Check(tile.heightmapMaximumLOD == 0 && tile.heightmapMinimumLODSimplification == 0, "LOD defaults");
            Check(tile.patchBoundsMultiplier == Vector3.one, "Default bounds");
            Check(data.GetPatchMinMaxHeights().Length == 21, "Leaf and parent count");
            Check(data.GetMaximumHeightError().Length == 21, "Errors at every level");
            tile.enableHeightmapLODFrustumCulling = false;
            tile.heightmapMinimumLODSimplification = 4;
            tile.heightmapMaximumLOD = 4;
        }
        else if (stage == 1)
        {
            Check(tile.heightmapMinimumLODSimplification == 2 && tile.heightmapMaximumLOD == 0, "Keep finest level");
            Check(!tile.enableHeightmapLODFrustumCulling, "Offscreen detail");
            tile.heightmapMinimumLODSimplification = 0;
            tile.heightmapMaximumLOD = 1;
            tile.heightmapMinimumLODSimplification = 1;
            tile.patchBoundsMultiplier = new Vector3(2f, .5f, .25f);
            tile.heightmapPixelError = 1.5f;
            data.SetHeights(3, 5, new float[,] { { 1f } });
            Check(data.GetHeight(3, 5) == 4f, "Source peak");
            Record();
        }
        else if (stage == 2)
        {
            Check(tile.heightmapMaximumLOD == 1 && tile.heightmapMinimumLODSimplification == 1, "Fixed middle level");
            Check(tile.heightmapPixelError == 1.5f && tile.patchBoundsMultiplier.z == .25f, "Retained settings");
            var p = data.GetPatchMinMaxHeights();
            Check(p[0].min == 0 && p[0].max == 1 && p[1].max == 0, "Leaf extents");
            Check(p[16].max == 1 && p[20].max == 1, "Parent extents");
            var e = data.GetMaximumHeightError();
            Check(e[0] == 0 && e[16] == 1 && e[20] == 1, "Parent residuals");
            for (var i = 0; i < p.Length; i++)
            {
                p[i].min = .1f;
                p[i].max = .9f;
                e[i] = 0f;
            }
            data.OverrideMinMaxPatchHeights(p);
            data.OverrideMaximumHeightError(e);
        }
        else if (stage == 3)
        {
            Check(data.GetPatchMinMaxHeights()[0].max == 1, "Render-only extents");
            Check(data.GetMaximumHeightError()[20] == 1, "Render-only errors");
            Check(data.GetHeight(3, 5) == 4f, "Height retained");
            tile.heightmapMaximumLOD = 0;
            tile.heightmapMinimumLODSimplification = 0;
            tile.enableHeightmapLODFrustumCulling = true;
            data.SetHeightsDelayLOD(55, 55, new float[,] { { .5f } });
            Check(float.IsPositiveInfinity(data.GetMaximumHeightError()[20]), "Pending parent");
            Record();
            data.SyncHeightmap();
        }
        else if (stage == 4)
        {
            var e = data.GetMaximumHeightError();
            Check(e[0] == 0 && e[15] == 0, "Synchronized leaves");
            Check(e[16] == 1 && e[19] > .49f && e[19] < .51f && e[20] == 1, "Independent branches");
            Check(tile.enableHeightmapLODFrustumCulling, "Cull offscreen");
            data.SetHoles(7, 9, new bool[,] { { false } });
            Check(data.IsHole(7, 9) && !data.IsHole(9, 7), "Hole coordinates");
            Record();
        }
        else if (stage == 5)
        {
            data.SetHoles(7, 9, new bool[,] { { true } });
            Check(!data.IsHole(7, 9), "Fill hole");
            data.SetHeights(3, 5, new float[,] { { 0 } });
            Check(data.GetPatchMinMaxHeights()[0].max == 0, "Invalidated extents");
            Check(data.GetMaximumHeightError()[16] == 0, "Invalidated branch");
            Check(data.GetMaximumHeightError()[20] > .49f, "Other peak remains");
        }
        else if (stage == 6)
        {
            data.heightmapResolution = 33;
            Check(data.GetMaximumHeightError().Length == 5, "Resolution change");
            Check(data.GetPatchMinMaxHeights().Length == 5, "Reallocated pyramid");
            data.SetHeights(0, 0, new float[33, 33]);
            Record();
        }
        else
        {
            Check(data.GetMaximumHeightError()[4] == 0, "Flat parent");
            Check(data.GetPatchMinMaxHeights()[4].max == 0, "Flat extent");
            Destroy(tile.gameObject);
            Destroy(data);
        }
        sections[stage++] = count;
        complete = stage == sections.Length;
    }
}
