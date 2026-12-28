using UnityEngine;

// A reversible brush across a terrain seam. Run the same game code in
// the unmodified standalone player and in the sealed Lens.
public sealed class WindbreakTrial : MonoBehaviour
{
    public Terrain terrain;
    public TerrainCollider ground;
    public TerrainData source;
    public int checks, count, stage;
    public int[] sections=new int[128];
    public float[] samples=new float[8192];
    public string failure;
    public bool complete;

    void Check(bool ok, string message)
    {
        checks++;
        if(!ok && string.IsNullOrEmpty(failure))failure=message;
    }
    void Note(float f)
    {
        if(!float.IsFinite(f)&&string.IsNullOrEmpty(failure))failure="non-finite value";
        samples[count++]=f;
    }
    void Note(bool ok) => Note(ok?1f:0f);
    void Note(Vector2 p){ Note(p.x); Note(p.y); }
    void End() => sections[stage++]=count;
    TerrainData grid;
    TerrainLayer[] layers;
    int images,heights,step;
    RectInt imageArea,heightArea;
    bool imageSync,heightSync;
    string channel;

    void HeightChanged(Terrain t, RectInt rect, bool sync)
    {
        if(t!=terrain)return;
        heights++;heightArea=rect;heightSync=sync;
    }
    void TextureChanged(Terrain t, string name, RectInt rect, bool sync)
    {
        if(t!=terrain)return;
        images++;channel=name;imageArea=rect;imageSync=sync;
    }
    void Rect(RectInt r){Note(r.x); Note(r.y); Note(r.width); Note(r.height);}
    void Events()
    {
        Note(images); Note(channel==TerrainData.AlphamapTextureName);
        Note(channel==TerrainData.HolesTextureName); Note(imageSync); Rect(imageArea);
        Note(heights); Note(heightSync); Rect(heightArea);
        images=heights=0;
        End();
    }
    void RGBA(Color c){ Note(c.r); Note(c.g); Note(c.b); Note(c.a); }
    void Layer(TerrainLayer item)
    {
        Note(item.tileSize);Note(item.tileOffset);
        Note(item.normalScale);Note(item.metallic);Note(item.smoothness);
        Note((int)item.smoothnessSource);RGBA(item.specular);
        RGBA(item.diffuseRemapMin);RGBA(item.diffuseRemapMax);
        RGBA(item.maskMapRemapMin);RGBA(item.maskMapRemapMax);
        Note(item.diffuseTexture!=null);Note(item.normalMapTexture!=null);Note(item.maskMapTexture!=null);
        End();
    }
    void Region(TerrainData t,int x,int y,int w,int h)
    {
        var a=t.GetAlphamaps(x,y,w,h);
        Check(a.GetLength(0)==h&&a.GetLength(1)==w&&a.GetLength(2)==t.alphamapLayers,"region");
        for(int i=0;i<h;i++)
            for(int j=0;j<w;j++)
                for(int l=0;l<t.alphamapLayers;l++)Note(a[i,j,l]);
        End();
    }
    void Inspect(TerrainData t)
    {
        Note(t.alphamapResolution);Note(t.alphamapWidth);Note(t.alphamapHeight);Note(t.alphamapLayers);
        Note(t.alphamapTextureCount);Note(t.alphamapTextures.Length);Note(t.baseMapResolution);
        End();
    }
    void Control(int x,int y)
    {
        var a=grid.alphamapTextures;
        for(int i=0;i<a.Length;i++)
        {
            Check(a[i]==grid.GetAlphamapTexture(i),"map identity");
            Note(a[i].width);Note(a[i].height);Note(a[i].isReadable);
            RGBA(a[i].GetPixel(x,y));
        }
        End();
    }
    void Start()
    {
        Check(terrain.terrainData==source&&ground.terrainData==source,"shared asset");
        grid=Instantiate(source);
        terrain.terrainData=grid;
        ground.terrainData=grid;
        TerrainCallbacks.heightmapChanged+=HeightChanged;
        TerrainCallbacks.textureChanged+=TextureChanged;
        Check(TerrainData.AlphamapTextureName=="alphamap"&&TerrainData.HolesTextureName=="holes","channels");
        Inspect(grid);
        Grove();
        layers=grid.terrainLayers;
        Layer(layers[0]);
        Check(layers[0].diffuseTexture.width==4,"layer pixels");
        Region(grid,30,29,5,7);
        var sand=new TerrainLayer();
        Layer(sand);
        sand.tileSize=new Vector2(3,2);
        sand.tileOffset=new Vector2(-.25f,.125f);
        sand.metallic=.125f;sand.normalScale=.75f;sand.smoothness=.875f;
        sand.specular=new Color(.125f,.3f,.375f,.5f);
        sand.diffuseRemapMin=new Vector4(.2f,.02f,.02f,0);
        sand.diffuseRemapMax=new Vector4(1,.65f,.17f,1);
        sand.maskMapRemapMin=new Vector4(.02f,.04f,.08f,.1f);
        sand.maskMapRemapMax=new Vector4(.5f,.4f,.6f,.9f);
        sand.diffuseTexture=layers[1].diffuseTexture;
        Layer(sand);
        var list=new TerrainLayer[]{layers[0],layers[1],layers[2],layers[3],sand};
        grid.terrainLayers=list;
        list[4]=null;
        Check(grid.terrainLayers[4]==sand,"layer list copied");
        Inspect(grid);
        Region(grid,31,28,3,6);
        Control(32,31);
        Events();
    }
    // The leading edge, center and tail use different layer weights.
    // The player data pins UNorm rounding and channel packing.
    void Stroke(int n)
    {
        int x=4+n*2,y=29+Mathf.RoundToInt(4*Mathf.Sin(n*.44f));
        var a=grid.GetAlphamaps(x,y,7,5);
        for(int i=0;i<5;i++)for(int j=0;j<7;j++)
        {
            float pressure=Mathf.Clamp01(1-(i-2)*(i-2)*.18f-(j-3)*(j-3)*.09f);
            for(int k=0;k<4;k++)a[i,j,k]*=1-pressure;
            a[i,j,4]+=pressure*(1-a[i,j,4]);
        }
        grid.SetAlphamaps(x,y,a);
        grid.SetBaseMapDirty();
        terrain.Flush();
        Region(grid,x,y,7,5);
        Control(x+2,y+1);
        Events();
    }
    void Tree(TreeInstance t)
    {
        Note(t.position.x);Note(t.position.y);Note(t.position.z);
        Note(t.widthScale);Note(t.heightScale);Note(t.rotation);Note(t.prototypeIndex);
        RGBA(t.color); RGBA(t.lightmapColor);
        End();
    }
    void Detail(DetailPrototype layer)
    {
        Note(layer.prototypeTexture!=null);Note(layer.prototype!=null);
        Note(layer.minWidth);Note(layer.maxWidth);Note(layer.minHeight); Note(layer.maxHeight);
        Note(layer.alignToGround); Note(layer.noiseSeed); Note(layer.noiseSpread);
        Note(layer.holeEdgePadding); Note(layer.density); Note(layer.positionJitter);
        Note(layer.targetCoverage); Note((int)layer.renderMode);
        Note(layer.usePrototypeMesh); Note(layer.useDensityScaling); Note(layer.useInstancing);
        RGBA(layer.healthyColor); RGBA(layer.dryColor); Note(layer.Validate());
        End();
    }
    void Density()
    {
        Note(grid.detailResolution); Note(grid.detailResolutionPerPatch);
        Note(grid.detailPatchCount); Note(grid.detailWidth); Note(grid.detailHeight);
        Note(grid.maxDetailScatterPerRes); Note((int)grid.detailScatterMode);
        var ls=grid.GetSupportedLayers(0,0,grid.detailWidth,grid.detailHeight);
        Note(ls.Length); Note(ls.Length>0?ls[0]:-1);
        End();
    }
    void Grove()
    {
        var old=grid.treePrototypes;
        Check(old.Length==1&&old[0].prefab!=null,"tree prefab");
        Check(grid.treeInstanceCount==2,"authored trees");
        var oak=new TreePrototype(old[0]);
        Note(oak.Equals(old[0])); Note(oak.bendFactor); Note(oak.navMeshLod);
        Note(oak.prefab==old[0].prefab); Note(grid.treeInstances.Length);
        End();
        var first=grid.GetTreeInstance(0);
        Tree(first);
        var next=first;
        next.widthScale=.65f;next.heightScale=1.25f;
        next.color=new Color32(168,218,192,255);
        grid.SetTreeInstance(0,next);
        Tree(grid.GetTreeInstance(0));Tree(source.GetTreeInstance(0));
        next.position=new Vector3(.6f,.25f,.125f);
        grid.SetTreeInstances(new[]{first,next},true);
        Tree(grid.GetTreeInstance(1));
        next.position=new Vector3(.3f,0,.2f);
        terrain.AddTreeInstance(next);
        Check(grid.treeInstanceCount==3,"add tree");
        Tree(grid.GetTreeInstance(2));
        var list=grid.treeInstances;
        list[2].rotation=.25f;
        grid.treeInstances=list;
        Tree(grid.GetTreeInstance(2));
        var settings=grid.detailPrototypes;
        Check(settings.Length==1,"details");
        Detail(settings[0]); Detail(new DetailPrototype(settings[0]));
        Density();
        var patch=grid.GetDetailLayer(1,2,4,3,0);
        Note(patch.GetLength(0));Note(patch.GetLength(1));
        for(int y=0;y<patch.GetLength(0);y++)for(int x=0;x<patch.GetLength(1);x++)Note(patch[y,x]);
        End();
        var counts=new int[3,5];
        for(int y=0;y<3;y++)for(int x=0;x<5;x++)counts[y,x]=y*5+x+1;
        grid.SetDetailLayer(7,6,0,counts);
        var applied=grid.GetDetailLayer(7,6,5,3,0);
        for(int y=0;y<applied.GetLength(0);y++)for(int x=0;x<applied.GetLength(1);x++)Note(applied[y,x]);
        End();
        var backup=grid.GetDetailLayer(new Vector2Int(7,6),new Vector2Int(5,3),0);
        Check(applied.Length==backup.Length,"detail overloads");
        var ids=grid.GetSupportedLayers(new Vector2Int(8,7),new Vector2Int(2,2));
        Note(ids.Length); Note(ids.Length>0?ids[0]:-1);
        grid.wavingGrassAmount=.22f;grid.wavingGrassSpeed=.75f;grid.wavingGrassStrength=.35f;
        grid.wavingGrassTint=new Color(.9f,.8f,.4f,1);
        Note(grid.wavingGrassAmount); Note(grid.wavingGrassSpeed); Note(grid.wavingGrassStrength); RGBA(grid.wavingGrassTint);
        End();
        grid.SetDetailResolution(40,16);
        Density();
        grid.detailPrototypes=new DetailPrototype[0];
        Check(grid.detailPrototypes.Length==0,"remove detail");
        grid.detailPrototypes=settings;
        grid.SetDetailResolution(32,8);
        grid.SetDetailLayer(new Vector2Int(7,6),0,counts);
        Density();
        grid.RefreshPrototypes();
    }
    void Surfaces()
    {
        Note((int)Terrain.heightmapFormat); Note((int)Terrain.heightmapTextureFormat);
        Note((int)Terrain.heightmapRenderTextureFormat);Note((int)Terrain.holesFormat);
        Note((int)Terrain.holesRenderTextureFormat);Note((int)Terrain.compressedHolesFormat);
        Note((int)Terrain.compressedHolesTextureFormat);
        var heights=grid.heightmapTexture;
        Note(heights.width);Note(heights.height);Note(heights.IsCreated());
        Note(grid.enableHolesTextureCompression);
        grid.enableHolesTextureCompression=false;
        var groundMap=grid.holesTexture;
        Note(groundMap.width); Note(groundMap.height); Note(groundMap is RenderTexture);
        End();
        var active=RenderTexture.active;
        var area=new RectInt(2,2,3,2);
        var to=new Vector2Int(4,7);
        var elevation=new RenderTexture(8,8,0,Terrain.heightmapRenderTextureFormat,RenderTextureReadWrite.Linear);
        var control=new RenderTexture(8,8,0,RenderTextureFormat.ARGB32,RenderTextureReadWrite.Linear);
        var holes=new RenderTexture(8,8,0,Terrain.holesRenderTextureFormat,RenderTextureReadWrite.Linear);
        try
        {
            RenderTexture.active=elevation;
            GL.Clear(false,true,new Color(4567f/65535f,0,0,1));
            grid.CopyActiveRenderTextureToHeightmap(area,to,TerrainHeightmapSyncControl.HeightAndLod);
            Note(grid.GetHeight(4,7));Note(grid.GetHeight(6,8));Note(grid.GetHeight(3,7));End();
            grid.DirtyHeightmapRegion(new RectInt(4,7,3,2),TerrainHeightmapSyncControl.HeightAndLod);
            grid.SyncHeightmap();
            Note(grid.GetHeight(4,7)); Note(grid.GetHeight(6,8));End();
            RenderTexture.active=holes;
            GL.Clear(false,true,Color.black);
            grid.CopyActiveRenderTextureToTexture(TerrainData.HolesTextureName,0,area,to,false);
            grid.SyncTexture(TerrainData.HolesTextureName);
            Note(grid.IsHole(4,7));Note(grid.IsHole(6,8));Note(grid.IsHole(3,7));End();
            RenderTexture.active=control;
            GL.Clear(false,true,new Color(.2f,.8f,0,0));
            grid.CopyActiveRenderTextureToTexture(TerrainData.AlphamapTextureName,0,area,to,false);
            var region=new RectInt(to,new Vector2Int(3,2));
            grid.DirtyTextureRegion(TerrainData.AlphamapTextureName,region,false);
            grid.SyncTexture(TerrainData.AlphamapTextureName);
            Region(grid,3,7,4,3);
        }
        finally
        {
            RenderTexture.active=active;
            elevation.Release();holes.Release();control.Release();
            Destroy(elevation);Destroy(holes);Destroy(control);
        }
        Check(RenderTexture.active==active,"restore target");
        terrain.Flush();
    }
    void LodEvent()
    {
        Note(heights);Note(heightSync);Rect(heightArea);
        heights=0;
    }
    void Patches()
    {
        var data=new TerrainData();
        Note((int)data.detailScatterMode);Note(data.maxDetailScatterPerRes);
        data.SetDetailScatterMode(DetailScatterMode.CoverageMode);
        Note((int)data.detailScatterMode);Note(data.maxDetailScatterPerRes);
        data.SetDetailScatterMode(DetailScatterMode.InstanceCountMode);
        Note((int)data.detailScatterMode);Note(data.maxDetailScatterPerRes);
        End();
        data.heightmapResolution=65;
        terrain.terrainData=data;
        TerrainCallbacks.heightmapChanged+=HeightChanged;
        var brush=new float[1,1];
        brush[0,0]=.375f;
        data.SyncHeightmap();
        LodEvent();
        for(int k=0;k<6;k++)
        {
            int x=k==0?0:k==1?1:k==2?15:k==3?16:k==4?17:64;
            data.SetHeightsDelayLOD(x,64-x,brush);
            LodEvent();
            data.SyncHeightmap();
            LodEvent();
            data.SyncHeightmap();
            LodEvent();
        }
        End();
        data.SetHeightsDelayLOD(3,4,brush);
        data.SetHeightsDelayLOD(40,36,brush);
        LodEvent();
        data.SyncHeightmap();
        LodEvent();
        data.SetHeightsDelayLOD(6,29,brush);
        data.SetHeights(48,40,brush);
        LodEvent();
        data.SyncHeightmap();
        LodEvent();
        data.SetHeightsDelayLOD(16,32,brush);
        data.SetHeights(16,32,brush);
        LodEvent();
        data.SyncHeightmap();
        LodEvent();
        End();
        data.DirtyHeightmapRegion(new RectInt(8,35,4,2),TerrainHeightmapSyncControl.None);
        LodEvent();
        data.SyncHeightmap();
        LodEvent();
        data.DirtyHeightmapRegion(new RectInt(4,6,3,1),TerrainHeightmapSyncControl.HeightOnly);
        LodEvent();
        data.SyncHeightmap();
        LodEvent();
        data.DirtyHeightmapRegion(new RectInt(50,24,1,1),TerrainHeightmapSyncControl.HeightAndLod);
        LodEvent();
        data.SyncHeightmap();
        LodEvent();
        End();
        TerrainCallbacks.heightmapChanged-=HeightChanged;
        terrain.terrainData=grid;
        Destroy(data);
    }
    void EndPath()
    {
        Region(source,30,29,5,7);
        Region(grid,30,29,5,7);
        var snapshot=Instantiate(grid);
        var b=new float[1,3,5];
        b[0,0,0]=.1f;b[0,0,4]=.9f;
        b[0,1,1]=.5f;b[0,1,2]=.5f;
        b[0,2,2]=.125f;b[0,2,3]=.875f;
        grid.SetAlphamaps(31,31,b);
        Region(grid,31,31,3,1);
        Region(snapshot,31,31,3,1);
        Control(31,31);
        Events();
        var batch=new float[3,4];
        batch[0,0]=.25f;batch[1,2]=.125f;
        grid.SetHeightsDelayLOD(15,19,batch);
        Events();
        grid.SyncHeightmap();
        Events();
        var holes=new bool[1,3];
        holes[0,0]=true;holes[0,2]=true;
        grid.SetHoles(6,16,holes);
        Check(grid.IsHole(7,16)&&!grid.IsHole(8,16),"hole");
        Events();
        TerrainCallbacks.heightmapChanged-=HeightChanged;
        TerrainCallbacks.textureChanged-=TextureChanged;
        grid.SetHeights(15,19,batch);
        Events();
        var scratch=new TerrainData();
        scratch.terrainLayers=layers;
        scratch.alphamapResolution=32;
        scratch.baseMapResolution=64;
        Inspect(scratch);
        Region(scratch,0,0,2,2);
        scratch.SetAlphamaps(1,3,source.GetAlphamaps(5,5,2,2));
        Region(scratch,1,3,2,2);
        scratch.alphamapResolution=64;
        Inspect(scratch);
        Region(scratch,1,3,4,5);
        grid.terrainLayers=layers;
        Inspect(grid);
        Region(grid,29,30,3,2);
        Control(30,31);
        Events();
        Surfaces();
        Patches();
        terrain.terrainData=snapshot;
        ground.terrainData=snapshot;
        terrain.Flush();
        complete=string.IsNullOrEmpty(failure);
    }
    void Update()
    {
        if(step<24)Stroke(step);
        else if(step==24)EndPath();
        step++;
    }
}
