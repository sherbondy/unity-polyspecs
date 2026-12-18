using System;
using System.Collections.Generic;
using UnityEngine;
using UnityEngine.XR.ARFoundation;
using UnityEngine.XR.ARSubsystems;

namespace PolySpecs.Arcade.TideBell
{
    // Run after the input controller. Only an anchor created by this game
    // and selected for relocation can be erased. Never store a room pose.
    [DefaultExecutionOrder(100)]
    public sealed class TableAnchor : MonoBehaviour
    {
        const string Key="TideBell.WorldAnchor";
        public TideBell game;
        public ARPlaneManager planes;
        public ARRaycastManager rays;
        public ARAnchorManager anchors;
        public Transform footprint;
        public ARAnchor table;
        public bool saved, busy;
        readonly List<ARRaycastHit> hits=new List<ARRaycastHit>();
        SerializableGuid key;
        bool checkedStore, attemptedSave, blocked;
        float nextTry;

        void Forget()
        {
            PlayerPrefs.DeleteKey(Key);
            PlayerPrefs.Save();
            saved=false;
        }

        void Retry(string line)
        {
            game.WaitForTable(line,true);
            nextTry=Time.unscaledTime+4;
            blocked=true;
        }

        async void Find()
        {
            busy=true;
            try
            {
                game.WaitForTable("Looking for your saved table",false);
                var result=await anchors.TryLoadAnchorAsync(key,destroyCancellationToken);
                if(!this)return;
                if(!result.status.IsSuccess())
                {
                    if(result.status.statusCode==XRResultStatus.StatusCode.NotFound)
                    {
                        Forget();
                        blocked=false;
                    }
                    else Retry("Look around the saved spot or hold to move");
                    return;
                }
                table=result.value;
                blocked=false;
                game.course.Begin();
            }
            catch(OperationCanceledException){}
            catch(Exception){if(this)Retry("Could not load the table. Retrying");}
            finally{busy=false;}
        }

        async void Place(Pose pose)
        {
            busy=true;
            footprint.gameObject.SetActive(false);
            game.WaitForTable("Setting the mooring",false);
            try
            {
                var result=await anchors.TryAddAnchorAsync(pose);
                if(!this)
                {
                    if(anchors&&result.status.IsSuccess()&&result.value)anchors.TryRemoveAnchor(result.value);
                    return;
                }
                if(!result.status.IsSuccess())
                {
                    Retry("No anchor yet. Keep the table in view");
                    return;
                }
                table=result.value;
                attemptedSave=false;
                game.course.Begin();
            }
            catch(Exception){if(this)Retry("Check tracking and try another spot");}
            finally{busy=false;}
        }

        async void Remember()
        {
            busy=true;
            attemptedSave=true;
            try
            {
                var result=await anchors.TrySaveAnchorAsync(table,destroyCancellationToken);
                if(!this||!result.status.IsSuccess())return;
                key=result.value;
                saved=true;
                try
                {
                    PlayerPrefs.SetString(Key,key.guid.ToString("N"));
                    PlayerPrefs.Save();
                }
                catch(PlayerPrefsException)
                {
                    // Already saved by the provider. If we cannot keep its
                    // identifier, release this save instead of orphaning it.
                    var undone=await anchors.TryEraseAnchorAsync(key);
                    if(undone.IsSuccess())saved=false;
                }
            }
            catch(OperationCanceledException){}
            catch(Exception){if(this)Debug.LogWarning("Tide Bell could not save this location.");}
            finally{busy=false;}
        }

        async void MoveTable()
        {
            busy=true;
            game.WaitForTable("Clearing the mooring",false);
            try
            {
                if(saved)
                {
                    var erased=await anchors.TryEraseAnchorAsync(key,destroyCancellationToken);
                    if(!this)return;
                    if(!erased.IsSuccess()&&erased.statusCode!=XRResultStatus.StatusCode.NotFound)
                    {
                        Retry("Move failed. Hold again to retry");
                        return;
                    }
                    Forget();
                }
                if(table)anchors.TryRemoveAnchor(table);
                table=null;
                blocked=false;
            }
            catch(OperationCanceledException){}
            catch(Exception){if(this)Retry("Move failed. Hold again to retry");}
            finally{busy=false;}
        }

        bool Inside(ARPlane plane,Vector3 world)
        {
            // A centre hit is insufficient for the 38 cm tray. Keep the
            // footprint inside the measured polygon, including notches.
            var point=plane.transform.InverseTransformPoint(world);
            var p=new Vector2(point.x,point.z);
            var edge=plane.boundary;
            if(!edge.IsCreated||edge.Length<3)return false;
            var a=edge[edge.Length-1];
            for(int i=0;i<edge.Length;i++)
            {
                var b=edge[i];
                var ab=b-a;
                float t=Mathf.Clamp01(Vector2.Dot(p-a,ab)/Mathf.Max(ab.sqrMagnitude,.000001f));
                if((p-a-ab*t).sqrMagnitude<.04f)return false;
                a=b;
            }
            return true;
        }

        bool Locate(out Pose point)
        {
            point=Pose.identity;
            if(!rays.Raycast(game.aim,hits,TrackableType.PlaneWithinPolygon))return false;
            foreach(var hit in hits)
            {
                var plane=planes.GetPlane(hit.trackableId);
                if(!plane||plane.trackingState!=TrackingState.Tracking||
                    plane.alignment!=PlaneAlignment.HorizontalUp||!Inside(plane,hit.pose.position))continue;
                var forward=Vector3.ProjectOnPlane(hit.pose.position-game.eye.transform.position,Vector3.up);
                if(forward.sqrMagnitude<.01f)forward=Vector3.forward;
                point=new Pose(hit.pose.position,Quaternion.LookRotation(forward));
                return true;
            }
            return false;
        }

        void Update()
        {
            if(busy)return;
            if(game.moveRequested){MoveTable();return;}
            if(ARSession.state!=ARSessionState.SessionTracking)
            {
                footprint.gameObject.SetActive(false);
                game.WaitForTable("Look around to start tracking",saved);
                return;
            }
            if(!checkedStore)
            {
                checkedStore=true;
                string text=PlayerPrefs.GetString(Key);
                if(Guid.TryParse(text,out Guid read)&&read!=Guid.Empty)
                {
                    key=new SerializableGuid(read);
                    saved=true;
                    Find();
                    return;
                }
            }
            if(blocked&&Time.unscaledTime<nextTry)return;
            blocked=false;
            if(!table&&saved){Find();return;}
            if(table)
            {
                if(table.trackingState!=TrackingState.Tracking)
                {
                    game.WaitForTable("Scan the spot or hold to move",true);
                    return;
                }
                var t=table.transform;
                game.ShowBoard(new Pose(t.position,t.rotation),saved?"Saved":attemptedSave?"This session":"Saving");
                if(!attemptedSave&&!saved)Remember();
                return;
            }
            bool found=Locate(out var target);
            footprint.gameObject.SetActive(found);
            game.WaitForTable(found?"Pinch to place the harbor":"Aim at a clear, flat table",false);
            if(found)
            {
                footprint.SetPositionAndRotation(target.position,target.rotation);
                if(game.pressed)Place(target);
            }
        }
    }
}
