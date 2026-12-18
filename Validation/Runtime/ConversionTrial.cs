using UnityEngine;
using Unity.Mathematics;

// Exercise all seven pairs in both directions. Changing a source after
// conversion exposes aliasing. A symmetric matrix would hide a transpose.
public sealed class ConversionTrial : MonoBehaviour
{
    public int count;
    public float[] scalars=new float[58];
    public int[] cells=new int[10];
    public uint[] hashes=new uint[4];

    void Store(float value)=>scalars[count++]=value;

    public void Start()
    {
        Vector2 pair=new Vector2(-12.5f,0.625f);
        float2 a=pair;
        pair.x=99;
        Vector2 a2=a;
        Store(a.x);Store(a.y);
        a.y=99;
        Store(a2.x);Store(a2.y);

        float3 axis=new float3(1.125f,-6.25f,17);
        Vector3 b=axis;
        axis.x=99;
        float3 b2=b;
        Store(b.x);Store(b.y);Store(b.z);
        b.z=99;
        Store(b2.x);Store(b2.y);Store(b2.z);

        Vector4 coords=new Vector4(8,-7,6,0);
        float4 c=coords;
        coords.y=99;
        Vector4 c2=c;
        Store(c.x);Store(c.y);Store(c.z);Store(c.w);
        c.w=99;
        Store(c2.x);Store(c2.y);Store(c2.z);Store(c2.w);

        var raw=new Quaternion(-1.25f,2,0.75f,-0.25f);
        quaternion rotation=raw;
        raw.w=99;
        Quaternion round=rotation;
        Store(rotation.value.x);Store(rotation.value.y);Store(rotation.value.z);Store(rotation.value.w);
        rotation.value.y=99;
        Store(round.x);Store(round.y);Store(round.z);Store(round.w);

        var transformData=new Matrix4x4(new Vector4(1,2,3,4),new Vector4(-5,6,7,8),
            new Vector4(9,-10,11,12),new Vector4(13,14,-15,16));
        float4x4 columns=transformData;
        transformData.m10=99;
        Matrix4x4 copy=columns;
        for(int i=0;i<4;i++){
            Store(columns.c0[i]);Store(columns.c1[i]);Store(columns.c2[i]);Store(columns.c3[i]);
        }
        columns.c2.w=99;
        for(int i=0;i<4;i++)for(int j=0;j<4;j++)Store(copy[i,j]);

        Vector2Int tile=new Vector2Int(int.MinValue,int.MaxValue);
        int2 xy=tile;
        tile.x=99;
        Vector2Int other=xy;
        cells[0]=xy.x;cells[1]=xy.y;
        xy.y=99;
        cells[2]=other.x;cells[3]=other.y;

        int3 index=new int3(-16777217,123456789,int.MaxValue);
        Vector3Int voxel=index;
        index.x=99;
        int3 key=voxel;
        cells[4]=voxel.x;cells[5]=voxel.y;cells[6]=voxel.z;
        voxel.y=99;
        cells[7]=key.x;cells[8]=key.y;cells[9]=key.z;
        hashes[0]=math.hash(key);
        var wide=math.hashwide(key);
        hashes[1]=wide.x;hashes[2]=wide.y;hashes[3]=wide.z;
    }
}
