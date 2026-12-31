using System;
using System.Collections.Generic;
using UnityEngine;
using UnityEngine.XR.Management;

namespace PolySpecs.Management
{
    // One instance per standalone player. No Unity project settings or desktop
    // loader assets are edited. The installed XR Management package owns its
    // normal startup callbacks, loader selection, lifecycle and shutdown.
    public sealed class PolySpecsLoader : XRLoaderHelper
    {
#if POLYSPECS_STANDALONE
        [RuntimeInitializeOnLoadMethod(RuntimeInitializeLoadType.SubsystemRegistration)]
        static void Configure()
        {
            if (XRGeneralSettings.Instance != null) return;
            var general = CreateInstance<XRGeneralSettings>();
            var loader = CreateInstance<PolySpecsLoader>();
            loader.name = "PolySpecs";
            var settings = CreateInstance<XRManagerSettings>();
            // A loaded settings asset registers its loader list in Awake.
            // Deserializing a copy reproduces that step for transient assets.
#pragma warning disable CS0618
            settings.loaders.Add(loader);
#pragma warning restore CS0618
            general.Manager = Instantiate(settings);
            Destroy(settings);
        }
#endif

        readonly List<ISubsystem> resume = new List<ISubsystem>();
        bool initialized;

        public override bool Initialize()
        {
            if (initialized) return true;
            initialized = true;
            var systems = new List<ISubsystem>();
            SubsystemManager.GetSubsystems(systems);
            foreach (var service in systems)
            {
                var type = service.GetType();
                if (!m_SubsystemInstanceMap.ContainsKey(type))
                    m_SubsystemInstanceMap.Add(type, service);
            }
            return true;
        }

        public override T GetLoadedSubsystem<T>()
        {
            if (!initialized) return null;
            // The same descriptor can provide a new instance after Destroy.
            // Check discovery even on a cache hit before exposing the service.
            var services = Lookup<T>.Services;
            SubsystemManager.GetSubsystems(services);
            var prior = base.GetLoadedSubsystem<T>();
            var current = prior != null && services.Contains(prior) ? prior :
                services.Count != 0 ? services[0] : null;
            services.Clear();
            if (prior != current)
            {
                if (current == null) m_SubsystemInstanceMap.Remove(typeof(T));
                else m_SubsystemInstanceMap[typeof(T)] = current;
            }
            return current;
        }

        static class Lookup<T> where T : class, ISubsystem
        {
            internal static readonly List<T> Services = new List<T>();
        }

        public override bool Start()
        {
            if (!initialized) return false;
            if (resume.Count == 0) return true;
            var live = new List<ISubsystem>();
            SubsystemManager.GetSubsystems(live);
            foreach (var service in resume)
                if (live.Contains(service)) service.Start();
            resume.Clear();
            return true;
        }

        public override bool Stop()
        {
            if (!initialized) return false;
            // Only restart services that were running. In particular, do not
            // turn on scene reconstruction when a project uses only hands.
            // A stop callback may load another subsystem or replace this one.
            var loaded = new List<ISubsystem>(m_SubsystemInstanceMap.Values);
            foreach (var service in loaded)
            {
                if (!service.running || resume.Contains(service)) continue;
                resume.Add(service);
                service.Stop();
            }
            return true;
        }

        public override bool Deinitialize()
        {
            if (initialized) Stop();
            resume.Clear();
            initialized = false;
            return base.Deinitialize();
        }
    }
}
