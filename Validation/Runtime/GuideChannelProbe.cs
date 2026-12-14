using UnityEngine;

// Compile next to Channel.cs extracted verbatim from the terrain manual.
public sealed class GuideChannelProbe : MonoBehaviour
{
    public Channel channel;
    public Terrain tile;
    public TerrainCollider floor;
    public TerrainData original;
    public int phase;
    int frames;
    bool Read(TerrainData grid, float y)
    {
        var spot=tile.GetPosition()+new Vector3(1,2,1);
        return tile.terrainData==grid && floor.terrainData==grid &&
            Mathf.Abs(grid.GetHeight(6,12)-.5f)<.001f &&
            Mathf.Abs(grid.GetHeight(7,12)-y)<.001f &&
            Mathf.Abs(grid.GetHeight(25,20)-y)<.001f &&
            Mathf.Abs(grid.GetHeight(25,21)-.5f)<.001f &&
            Mathf.Abs(tile.SampleHeight(spot)-y)<.001f &&
            floor.Raycast(new Ray(spot, Vector3.down),out var hit,3) &&
            Mathf.Abs(hit.point.y-tile.GetPosition().y-y)<.001f;
    }
    void Start()
    {
        var grid=tile.terrainData;
        if(grid==original||!Read(grid,.5f))return;
        phase++;
        channel.Dig();
        if(!Read(grid,.4f))return;
        phase++;
        channel.Dig();
        if(!Read(grid,.3f)||Mathf.Abs(original.GetHeight(16,16)-.5f)>.001f)return;
        phase++;
        Destroy(channel);
    }
    void Update()
    {
        if(++frames==6&&phase==3&&!channel&&Read(original,.5f))phase++;
    }
}
