using System;
using HappyHarvest;
using UnityEngine;

// Install in a private copy of the sample for the component comparison only.
public sealed class HouseReference : MonoBehaviour
{
    public DayCycleHandler cycle;
    public string actual;
    public string sceneHash;
    public string scriptHash;

    public static string Check(DayCycleHandler target)
    {
        if (!target || !target.LightsRoot || !target.DayLight || !target.NightLight ||
            target.AmbientLight || target.SunRimLight || target.MoonRimLight ||
            target.DayLightGradient == null || target.NightLightGradient == null ||
            target.AmbientLightGradient == null || target.SunRimLightGradient == null ||
            target.MoonRimLightGradient == null || target.ShadowAngle == null || target.ShadowLength == null)
            throw new InvalidOperationException("Unexpected house light assignments.");

        // First call uses the actual serialized fields. The next three are controls
        // on the transient instance only. Each supplies one more light to isolate
        // the null checks from every other statement in UpdateLight.
        string Run()
        {
            try { target.UpdateLight(.25f); return "completed"; }
            catch (NullReferenceException) { return "System.NullReferenceException"; }
        }

        var ambient = target.AmbientLight;
        var sun = target.SunRimLight;
        var moon = target.MoonRimLight;
        try
        {
            var original = Run();
            target.AmbientLight = target.DayLight;
            var first = Run();
            target.SunRimLight = target.DayLight;
            var second = Run();
            target.MoonRimLight = target.NightLight;
            return string.Join(",", original, first, second, Run());
        }
        finally
        {
            target.AmbientLight = ambient;
            target.SunRimLight = sun;
            target.MoonRimLight = moon;
        }
    }

    void Start()
    {
        try
        {
            actual = Check(cycle);
            if (!Application.isBatchMode) return;
            Debug.Log("PolySpecsHouse " + sceneHash + " " + scriptHash + " " + actual);
            Application.Quit(0);
        }
        catch (Exception error)
        {
            Debug.LogException(error);
            if (Application.isBatchMode) Application.Quit(1);
            else throw;
        }
    }
}
