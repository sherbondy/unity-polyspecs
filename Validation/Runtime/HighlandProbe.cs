using System.Collections.Generic;
using UnityEngine;

namespace PolySpecs.Measurements
{
    // Run the same code against an imported grid, an instance and a new tile.
    public sealed class HighlandProbe:MonoBehaviour
    {
        public Terrain tile;
        public TerrainData data;
        public TerrainCollider ground;
        public TerrainLayer layer;
        public int phase,passed;
        public float error;
        public Vector3 start;
        public TerrainData copy;
        public Terrain next;

        void Check(bool ok){if(ok)passed++;}
        void Near(float a,float b)
        {
            error=Mathf.Max(error,Mathf.Abs(a-b));
            Check(Mathf.Abs(a-b)<.0001f);
        }

        public void Inspect()
        {
            phase=1;passed=0;error=0;
            start=tile.GetPosition();
            Check(tile.terrainData==data&&ground.terrainData==data);
            Check(start==tile.transform.position&&tile.enabled&&tile.drawHeightmap);
            Check(data.heightmapResolution==33&&data.holesResolution==32);
            Check(data.terrainLayers.Length==2&&layer==data.terrainLayers[1]);
            Near(layer.tileSize.x,2);
            Check(data.alphamapLayers==2&&data.alphamapResolution==16&&data.alphamapTextureCount==1);
            var weights=data.GetAlphamaps(4,3,11,2);
            Check(weights.GetLength(0)==2&&weights.GetLength(1)==11&&weights.GetLength(2)==2);
            Near(weights[0,0,0],1);
            Near(weights[1,10,1],1);
            var heights=data.GetHeights(6,4,3,7);
            Check(heights.GetLength(0)==7&&heights.GetLength(1)==3);
            Near(data.GetHeight(8,10),heights[6,2]*data.size.y);
            var holes=data.GetHoles(13,12,5,6);
            Check(holes[0,0]&&!holes[3,3]&&data.IsHole(16,15));
            var samples=data.GetInterpolatedHeights(.25f,.125f,3,4,.0625f,.125f);
            Near(samples[2,1],data.GetHeight(10,12));
            data.GetInterpolatedHeights(samples,1,2,.25f,.25f,2,2,.125f,.0625f);
            Near(samples[3,2],data.GetHeight(12,10));
            Near(data.GetInterpolatedNormal(.23f,.45f).magnitude,1);
            Near(data.heightmapScale.x,.25f);
            Near(data.bounds.size.z,6);
            var aim=start+new Vector3(2.125f,4,1.6f);
            Near(tile.SampleHeight(aim),data.GetInterpolatedHeight(2.125f/8,1.6f/6));
            bool ray=ground.Raycast(new Ray(aim,Vector3.down),out var hit,10);
            Check(ray&&hit.collider==ground&&hit.triangleIndex==-1);
            Near(hit.point.y,tile.SampleHeight(aim)+start.y);
            Check(!ground.Raycast(new Ray(start+new Vector3(4.02f,4,3.02f),Vector3.down),out var miss,10));
        }

        public void Raise()
        {
            phase=2;
            copy=Instantiate(data);
            tile.terrainData=copy;
            ground.terrainData=copy;
            var heights=new float[4,6];
            var holes=new bool[4,6];
            for(int z=0;z<4;z++)for(int x=0;x<6;x++){
                heights[z,x]=.9f;holes[z,x]=true;
            }
            copy.SetHeightsDelayLOD(13,14,heights);
            copy.SetHolesDelayLOD(13,14,holes);
            copy.SyncHeightmap();
            tile.Flush();
            Check(tile.terrainData==copy&&ground.terrainData==copy&&copy!=data);
            Check(!copy.IsHole(16,15)&&data.IsHole(16,15));
            Check(copy.GetHeight(15,16)>data.GetHeight(15,16));
            Near(copy.GetSteepness(.5f,.5f),0);
            var above=start+new Vector3(4.04f,5,3.05f);
            Check(ground.Raycast(new Ray(above,Vector3.down),out var hit,10));
            Near(hit.point.y,copy.GetHeight(16,16)+start.y);
            Near(hit.normal.y,1);
        }

        public void Place()
        {
            phase=3;
            var fresh=new TerrainData();
            fresh.heightmapResolution=65;
            fresh.size=new Vector3(8,2,6);
            var block=new float[3,5];
            block[1,4]=.5f;
            fresh.SetHeights(60,1,block);
            var go=Terrain.CreateTerrainGameObject(fresh);
            next=go.GetComponent<Terrain>();
            go.transform.position=start+new Vector3(8,0,0);
            next.allowAutoConnect=tile.allowAutoConnect=false;
            tile.SetNeighbors(null,null,next,null);
            next.SetNeighbors(tile,null,null,null);
            Check(tile.rightNeighbor==next&&next.leftNeighbor==tile&&next.bottomNeighbor==null);
            Check(go.GetComponent<TerrainCollider>().terrainData==fresh);
            Near(next.SampleHeight(go.transform.position+new Vector3(8,0,6f/32)),1);
            var all=new List<Terrain>();
            Terrain.GetActiveTerrains(all);
            Check(all.Contains(tile)&&all.Contains(next));
            next.enabled=false;
            Terrain.GetActiveTerrains(all);
            Check(!all.Contains(next)&&all.Contains(tile));
            next.enabled=true;
            tile.drawHeightmap=false;
            Check(!tile.drawHeightmap&&tile.enabled);
        }

        public void Restore()
        {
            phase=4;
            tile.drawHeightmap=true;
            tile.terrainData=data;ground.terrainData=data;
            tile.SetNeighbors(null,null,null,null);
            Check(tile.rightNeighbor==null);
            Check(tile.drawHeightmap&&ground.terrainData.IsHole(16,16));
            Destroy(next.gameObject);
            Destroy(next.terrainData);
            Destroy(copy);
        }
        void Start(){Inspect();}
        void Update()
        {
            if(phase==1&&Time.frameCount>=23)Raise();
            if(phase==2&&Time.frameCount>=43)Place();
            if(phase==3&&Time.frameCount>=68)Restore();
        }
    }
}
