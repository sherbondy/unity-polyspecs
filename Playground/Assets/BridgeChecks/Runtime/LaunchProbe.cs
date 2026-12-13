using UnityEngine;
using UnityEngine.Tilemaps;
namespace PolySpecs.Checks
{
    public sealed class LaunchProbe : MonoBehaviour
    {
        public int count,total;
        void Start()
        {
            var map=GetComponent<Tilemap>();
            var p=new Vector3Int(4,0,0);
            if(count==2&&total==7&&map.GetSprite(p)==null&&map.GetColor(p).g==1)
                Debug.Log("Custom tile startup PASS");
        }
    }
}
