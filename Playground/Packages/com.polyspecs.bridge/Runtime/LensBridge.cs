using System;
using System.Collections.Generic;
using UnityEngine;
namespace PolySpecs
{
    /// <summary>Small, named message channel for Lens SDK integration. Register handlers in Lens JavaScript.</summary>
    public static class LensBridge
    {
        static readonly Dictionary<string,string> state = new Dictionary<string,string>();
        /// <summary>Invoked on the Unity main thread for messages addressed to Lens scripts.</summary>
        public static event Action<string,string> OnSend;
        /// <summary>Send a string to the named Lens handler. Payloads should be small and never contain secrets.</summary>
        public static void Send(string topic, string payload)
        {
            if (string.IsNullOrEmpty(topic) || topic.Length>64 || (payload?.Length??0)>4096)
                throw new ArgumentException("LensBridge topics require 1–64 characters and payloads at most 4096.");
            OnSend?.Invoke(topic,payload??"");
        }
        /// <summary>Latest value posted from a Lens script, or the supplied default.</summary>
        public static string Read(string topic, string fallback="") => state.TryGetValue(topic,out var value) ? value : fallback;
        /// <summary>Publish an inbound SDK value on the Unity main thread, including in editor tests.</summary>
        public static void Receive(string topic, string payload)
        {
            if (string.IsNullOrEmpty(topic) || topic.Length>64 || (payload?.Length??0)>4096 || (!state.ContainsKey(topic) && state.Count>=128)) return;
            state[topic]=payload??"";
        }
        [RuntimeInitializeOnLoadMethod(RuntimeInitializeLoadType.SubsystemRegistration)]
        static void Clear() { state.Clear(); OnSend=null; }
    }
}
