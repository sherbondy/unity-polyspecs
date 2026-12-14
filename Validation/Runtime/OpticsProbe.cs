using System.Collections.Generic;
using UnityEngine;

namespace PolySpecs.Measurements
{
    public sealed class OpticsProbe : MonoBehaviour
    {
        public Camera lens;
        public List<float> results;
        public int phase;
        void Add(float value)=>results.Add(float.IsFinite(value)?value:-9000f);
        void Add(bool value)=>Add(value?1:0);
        void Add(Vector3 p){Add(p.x);Add(p.y);Add(p.z);}
        void Add(Rect r){Add(r.x);Add(r.y);Add(r.width);Add(r.height);}
        void Add(Plane plane){Add(plane.normal);Add(plane.distance);}
        void Add(Matrix4x4 m){for(int i=0;i<16;i++)Add(m[i]);}
        void Add(Ray ray){Add(ray.origin);Add(ray.direction);}
        void Start()=>Measure();

        void Snapshot()
        {
            Add(lens.rect);Add(lens.pixelRect);
            Add(lens.pixelWidth);Add(lens.pixelHeight);Add(lens.scaledPixelWidth);Add(lens.scaledPixelHeight);
            Add(lens.aspect);Add(lens.orthographic);Add(lens.orthographicSize);
            Add(lens.fieldOfView);Add(lens.nearClipPlane);Add(lens.farClipPlane);
            Add((int)lens.cameraType);Add((int)lens.clearFlags);Add(lens.depth);
            Add(lens.usePhysicalProperties);Add(lens.focalLength);
            Add((Vector3)lens.sensorSize);Add((Vector3)lens.lensShift);Add((int)lens.gateFit);
            Add(lens.GetGateFittedFieldOfView());Add((Vector3)lens.GetGateFittedLensShift());
            Add(lens.projectionMatrix);Add(lens.nonJitteredProjectionMatrix);
            Add(lens.worldToCameraMatrix);Add(lens.cameraToWorldMatrix);Add(lens.cullingMatrix);
            Add(lens.CalculateObliqueMatrix(new Vector4(.1f,.8f,-.6f,-1.1f)));
            var corners=new Vector3[4];
            lens.CalculateFrustumCorners(new Rect(.16f,.25f,.48f,.51f),3.8f,Camera.MonoOrStereoscopicEye.Mono,corners);
            for(int i=0;i<4;i++)Add(corners[i]);
            var box=new Bounds(new Vector3(1,1,3),new Vector3(4,2,1));
            var planes=GeometryUtility.CalculateFrustumPlanes(lens);
            for(int i=0;i<6;i++)Add(planes[i]);
            Add(GeometryUtility.TestPlanesAABB(planes,box));
            box.center=new Vector3(80,31,-14);
            Add(GeometryUtility.TestPlanesAABB(planes,box));
            GeometryUtility.CalculateFrustumPlanes(lens.projectionMatrix*lens.worldToCameraMatrix,planes);
            Add(planes[0]);Add(planes[4]);
            for(int i=0;i<3;i++){
                var p=new Vector3(.09f+.43f*i,.83f-.31f*i,2+i*1.75f);
                var pixel=lens.ViewportToScreenPoint(p);
                Add(pixel);Add(lens.ScreenToViewportPoint(pixel));
                var world=lens.ViewportToWorldPoint(p);
                Add(world);Add(lens.ScreenToWorldPoint(pixel));
                Add(lens.WorldToScreenPoint(world));Add(lens.WorldToViewportPoint(world));
                Add(lens.WorldToViewportPoint(new Vector3(i,2,3-i)));
                Add(lens.ScreenPointToRay(pixel));Add(lens.ViewportPointToRay(p));
            }
        }
        public void Measure()
        {
            results=new List<float>();
            Snapshot();
            lens.rect=new Rect(.25f,.125f,.5f,.75f);
            lens.depth=4; lens.clearFlags=CameraClearFlags.Depth;
            lens.nearClipPlane=.31f;lens.farClipPlane=26.5f;
            lens.transform.localScale=new Vector3(2,3,4);
            Snapshot();
            lens.aspect=1.3f;
            lens.pixelRect=new Rect(48,64,576,432);
            lens.orthographic=true;lens.orthographicSize=3.25f;
            Snapshot();
            lens.ResetAspect();
            lens.orthographic=false;lens.fieldOfView=59;
            lens.worldToCameraMatrix=Matrix4x4.Scale(new Vector3(1,1,-1))*
                Matrix4x4.TRS(new Vector3(1,2,-3),Quaternion.Euler(8,40,3),Vector3.one).inverse;
            lens.projectionMatrix=Matrix4x4.Frustum(-.18f,.24f,-.15f,.2f,.31f,26.5f);
            Snapshot();
            lens.ResetWorldToCameraMatrix();
            lens.ResetProjectionMatrix();
            lens.usePhysicalProperties=true;
            lens.sensorSize=new Vector2(36,24);
            lens.lensShift=new Vector2(.12f,-.08f);
            for(int i=0;i<5;i++){
                lens.focalLength=31+i;
                lens.gateFit=(Camera.GateFitMode)i;
                Snapshot();
                var settings=new Camera.GateFitParameters(lens.gateFit,1.7f);
                Add((int)settings.mode);Add(settings.aspect);
                Camera.CalculateProjectionMatrixFromPhysicalProperties(out Matrix4x4 m,
                    lens.focalLength,lens.sensorSize,lens.lensShift,.22f,30,settings);
                Add(m);
            }
            lens.gateFit=Camera.GateFitMode.Horizontal;
            lens.fieldOfView=49;
            lens.rect=new Rect(0,0,1,1);
            Snapshot();
            lens.usePhysicalProperties=false;
            lens.cullingMatrix=Matrix4x4.identity;
            Add(lens.cullingMatrix);lens.ResetCullingMatrix();Add(lens.cullingMatrix);
            Add(Camera.FocalLengthToFieldOfView(50,24));Add(Camera.FieldOfViewToFocalLength(36,24));
            Add(Camera.HorizontalToVerticalFieldOfView(86,1.4f));
            Add(Camera.VerticalToHorizontalFieldOfView(62,1.5f));
            var look=Matrix4x4.LookAt(new Vector3(3,2,-1),new Vector3(-1,0,1),Vector3.up);
            Add(look);Add(Matrix4x4.Ortho(-2,4,-3,1,.25f,30));
            Add(Matrix4x4.Perspective(76,1.625f,.24f,30));
            var points=new[]{new Vector3(1,1,1),new Vector3(5,1,1),new Vector3(4,3,1),new Vector3(1,3,1)};
            var bounds=GeometryUtility.CalculateBounds(points,look);
            Add(bounds.center);Add(bounds.size);
            Add(GeometryUtility.TryCreatePlaneFromPolygon(points,out Plane plane));Add(plane);
            Add(GeometryUtility.TryCreatePlaneFromPolygon(new[]{Vector3.zero,Vector3.up},out Plane invalid));Add(invalid);
            var model=Matrix4x4.TRS(new Vector3(2,-2,1),Quaternion.Euler(6,9,-3),new Vector3(2,3,4));
            var section=new Plane(Vector3.up,1);
            Add(model.TransformPlane(section));
            Add(Plane.Translate(section,new Vector3(0,3,0)));
            section.Translate(new Vector3(0,-1,0));Add(section);
            var frustum=Matrix4x4.Frustum(-2,3,-1,2,.8f,7).decomposeProjection;
            Add(frustum.left);Add(frustum.right);Add(frustum.bottom);Add(frustum.top);
            Add(frustum.zNear);Add(frustum.zFar);
            Add(Matrix4x4.Frustum(frustum));
            lens.orthographic=false;
            lens.rect=new Rect(.11f,.123f,.73f,.45f);
            lens.ResetAspect();
            Snapshot();
            phase=1;
        }
    }
}
