using UnityEngine;

namespace PolySpecs.Checks
{
    public sealed class GridProbe : MonoBehaviour
    {
        public Grid source;
        public Vector3 center, inverse, point;
        public Vector3Int cell;
        void Start()
        {
            var grid=GetComponent<GridLayout>();
            center=source.GetCellCenterWorld(new Vector3Int(-1,3,2));
            cell=grid.WorldToCell(center);
            point=transform.localToWorldMatrix.MultiplyPoint3x4(grid.CellToLocalInterpolated(new Vector3(.3f,4.1f,-2.25f)));
            inverse=transform.worldToLocalMatrix.MultiplyPoint3x4(point);
        }
    }
}
