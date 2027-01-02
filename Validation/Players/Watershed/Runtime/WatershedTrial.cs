#pragma warning disable CS0618
using System;
using System.Collections.Generic;
using UnityEngine;
using UnityEngine.Rendering;
using UnityEngine.TerrainUtils;

[DefaultExecutionOrder(28000)]
public sealed class WatershedTrial : MonoBehaviour
{
    public int count, stage, checks;
    public int[] sections = new int[8];
    public float[] samples = new float[256];
    public string failure;
    public bool complete;
    public Material paint;
    Terrain west, center, north, east;
    TerrainData grid;
    MaterialPropertyBlock block;

    void Check(bool success, string reason)
    {
        checks++;
        samples[count++] = success ? 1f : 0f;
        if (!success && string.IsNullOrEmpty(failure)) failure = reason;
    }

    Terrain Place(int x, int z, int group)
    {
        var node = Terrain.CreateTerrainGameObject(grid);
        var tile = node.GetComponent<Terrain>();
        node.transform.position = new Vector3(x * 10, 0, z * 10);
        tile.groupingID = group;
        tile.allowAutoConnect = true;
        tile.drawHeightmap = false;
        return tile;
    }

    static bool Filter(Terrain tile) => tile.groupingID == 7;
    void Update()
    {
        if (complete) return;
        if (stage == 0)
        {
            grid = new TerrainData { heightmapResolution = 33, size = new Vector3(10, 5, 10) };
            west = Place(-1, 0, 7);
            center = Place(0, 0, 7);
            north = Place(0, 1, 7);
            east = Place(1, 0, 8);
            Check(Terrain.activeTerrains.Length == 4, "Live tiles");
            Check(west.GetPosition().x == -10 && north.GetPosition().z == 10, "Placement");
            Check(east.terrainData == center.terrainData, "Shared grid");
            Check(center.drawHeightmap == false && center.allowAutoConnect, "Flags");
        }
        else if (stage == 1)
        {
            TerrainUtility.AutoConnect();
            Check(center.leftNeighbor == west && west.rightNeighbor == center, "West edge");
            Check(center.topNeighbor == north && north.bottomNeighbor == center, "North edge");
            Check(center.rightNeighbor == null && east.leftNeighbor == null, "Isolated group");
            var placed = TerrainMap.CreateFromPlacement(center,null,true);
            var linked = TerrainMap.CreateFromConnectedNeighbors(center,null,true);
            var group = TerrainMap.CreateFromPlacement(Vector2.zero,new Vector2(10,10),Filter,false);
            var key = new TerrainTileCoord(-1,0);
            Check(placed.terrainTiles.Count == 3 && placed.GetTerrain(0,1) == north, "Placement map");
            Check(linked.terrainTiles.Count == 3 && linked.terrainTiles[key] == west, "Flood fill");
            Check(group.terrainTiles.Count == 3 && group.GetTerrain(-1,0) == west, "Custom filter");
            Check(new TerrainMap().GetTerrain(0,0) == null, "Empty map");
        }
        else if (stage == 2)
        {
            center.SetNeighbors(null,null,null,null);
            Check(center.topNeighbor == null && north.bottomNeighbor == center, "One-sided links");
            east.groupingID = 7;
            west.allowAutoConnect = false;
            TerrainUtility.AutoConnect();
            Check(center.leftNeighbor == null && west.rightNeighbor == center, "Excluded tile");
            Check(center.rightNeighbor == east && east.leftNeighbor == center, "Regroup");
            Check(center.topNeighbor == north, "Rebuild");
        }
        else if (stage == 3)
        {
            north.transform.position = Vector3.forward * 20;
            north.enabled = false;
            var tiles = new List<Terrain>{north};
            Terrain.GetActiveTerrains(tiles);
            Check(tiles.Count == 3 && !tiles.Contains(north), "Active list");
            TerrainUtility.AutoConnect();
            Check(center.topNeighbor == null, "Gap");
            north.enabled = true;
            north.transform.position = Vector3.forward * 10;
            west.allowAutoConnect = true;
            TerrainUtility.AutoConnect();
            Check(center.topNeighbor == north && center.rightNeighbor == east && center.leftNeighbor == west, "Restored");
        }
        else if (stage == 4)
        {
            block = new MaterialPropertyBlock();
            block.SetFloat("_Rate",7);
            center.GetSplatMaterialPropertyBlock(block);
            Check(block.isEmpty && block.GetFloat("_Rate") == 0, "Empty block");
            center.materialTemplate = paint;
            west.materialTemplate = paint;
            Check(center.materialTemplate == paint && west.materialTemplate == paint, "Shared material");
            block.SetColor("_Color",Color.red);
            block.SetFloat("_Rate",3);
            center.SetSplatMaterialPropertyBlock(block);
            block.SetFloat("_Rate",42);
            block.SetVector("_Other",Vector4.one);
            center.GetSplatMaterialPropertyBlock(block);
            Check(block.GetFloat("_Rate") == 3, "Snapshot");
            Check(block.GetColor("_Color") == Color.red && block.GetVector("_Other") == Vector4.zero, "Replace");
            west.GetSplatMaterialPropertyBlock(block);
            Check(block.isEmpty, "Per-tile block");
        }
        else if (stage == 5)
        {
            center.GetSplatMaterialPropertyBlock(block);
            Check(block.GetFloat("_Rate") == 3, "Persistent splat");
            bool missing = false;
            try { center.GetSplatMaterialPropertyBlock(null); }
            catch (ArgumentNullException) { missing = true; }
            Check(missing, "Destination");
            center.SetSplatMaterialPropertyBlock(null);
            center.GetSplatMaterialPropertyBlock(block);
            Check(block.isEmpty, "Clear splat");
            Check(center.shadowCastingMode == ShadowCastingMode.TwoSided, "Default shadows");
            center.shadowCastingMode = ShadowCastingMode.Off;
            center.reflectionProbeUsage = ReflectionProbeUsage.Off;
            center.renderingLayerMask = 5;
            Check(center.renderingLayerMask == 5 && center.shadowCastingMode == ShadowCastingMode.Off &&
                  center.reflectionProbeUsage == ReflectionProbeUsage.Off, "Draw state");
            Check(north.renderingLayerMask == 1 && north.shadowCastingMode == ShadowCastingMode.TwoSided, "Tile isolation");
        }
        else if (stage == 6)
        {
            center.lightmapIndex = 3;
            center.realtimeLightmapIndex = 65534;
            var layout = new Vector4(.25f,.5f,.75f,1);
            center.lightmapScaleOffset = layout;
            center.realtimeLightmapScaleOffset = layout;
            Check(center.lightmapIndex == 3 && center.realtimeLightmapIndex == 65534, "Maps");
            Check(center.lightmapScaleOffset == layout && center.realtimeLightmapScaleOffset == layout, "Transforms");
            center.lightmapIndex = 65535;
            center.realtimeLightmapIndex = -2;
            Check(center.lightmapIndex == -1 && center.realtimeLightmapIndex == -1, "Map limits");
            center.heightmapMaximumLOD = 123;
            center.detailObjectDensity = 3;
            center.treeLODBiasMultiplier = -.25f;
            Check(center.heightmapMaximumLOD == 1 && center.detailObjectDensity == 1, "Grid limits");
            Check(Mathf.Abs(center.treeLODBiasMultiplier - .001f) < .00001f, "Tree bias");
        }
        else
        {
            center.preserveTreePrototypeLayers = true;
            center.ignoreQualitySettings = true;
            Check(center.preserveTreePrototypeLayers && center.ignoreQualitySettings, "Foliage settings");
            Check(!east.preserveTreePrototypeLayers && !east.ignoreQualitySettings, "Per-tile settings");
            Check(center.terrainData.heightmapResolution == 33, "Grid intact");
            Destroy(west.gameObject);
            Destroy(center.gameObject);
            Destroy(north.gameObject);
            Destroy(east.gameObject);
            Destroy(grid);
        }
        sections[stage++] = count;
        complete = stage == sections.Length;
    }
}
