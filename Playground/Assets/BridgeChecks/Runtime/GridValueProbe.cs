using UnityEngine;

namespace PolySpecs.Checks
{
    // Exercises the same managed value paths used by a board with an offset origin.
    public sealed class GridValueProbe : MonoBehaviour
    {
        public Vector3Int start;
        public Vector2Int offset;
        public Rect clip;
        public RectInt cells;
        public Bounds bounds;
        public BoundsInt volume;
        public Vector3 surfaceNormal, surfacePoint;
        public Matrix4x4 local;
        public Vector4 tint;
        public int checksum,total,twod;
        public Vector3Int cell,rounded;
        public Vector3 world,back,scaled,nearest;
        public Vector2 clipCenter;
        public float distance,determinant,projected;
        public bool copied,crossing,inside,distinct;
        public int records;
        public GameObject marker;
        void Start()
        {
            foreach(var p in volume.allPositionsWithin)
            {
                checksum=checksum*17+p.x*7+p.y*11+p.z*13;
                total++;
            }
            foreach(var p in cells.allPositionsWithin)twod+=p.x*3+p.y*13;
            cell=start+Vector3Int.up*3+(Vector3Int)offset;
            rounded=Vector3Int.RoundToInt(new Vector3(-1.5f,2.5f,-.25f));
            var copy=volume;
            copy.xMin=2;
            copied=volume.xMin!=copy.xMin;
            inside=volume.Contains(volume.min)&&!volume.Contains(volume.max)&&cells.Contains(offset);
            var trs=Matrix4x4.TRS(new Vector3(1,2,3),Quaternion.Euler(40,30,20),new Vector3(1,2,3));
            var matrix=local*trs;
            world=matrix.MultiplyPoint3x4(cell);
            back=matrix.inverse.MultiplyPoint(world);
            scaled=matrix.MultiplyVector(Vector3.right);
            determinant=matrix.determinant;
            var duplicate=matrix;
            duplicate.m03=44;
            distinct=matrix.m03!=44;
            var temp=bounds;
            temp.Encapsulate(new Vector3(4,8,6));temp.Expand(1);
            nearest=temp.ClosestPoint(new Vector3(-10,9,4));
            // Plane is a runtime struct. Unity persists the inputs on a
            // scene component and constructs the plane during play.
            var plane=new Plane(surfaceNormal,surfacePoint);
            var ray=new Ray(Vector3.up*7,Vector3.down);
            crossing=plane.Raycast(ray,out distance);
            var r=clip;r.xMin=5;r.yMax=50;
            clipCenter=r.center;
            projected=Vector4.Dot(tint,Vector4.one);
            var first=Resources.Load<GameObject>("PolySpecsGridProbe/Marker");
            records=Resources.LoadAll<GameObject>("PolySpecsGridProbe").Length;
            marker=Instantiate(first);
        }
    }
}
