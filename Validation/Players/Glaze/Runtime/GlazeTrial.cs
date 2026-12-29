using System;
using UnityEngine;
using UnityEngine.Rendering;
// One script drives both players. It records observations before the
// external verifier reads either result.
[DefaultExecutionOrder(28000)]
public sealed class GlazeTrial : MonoBehaviour
{
    public int count, stage, checks;
    public int[] sections = new int[18];
    public float[] samples = new float[4096];
    public string failure;
    public bool complete;
    void Check(bool success, string reason)
    {
        checks++;
        if (!success && string.IsNullOrEmpty(failure)) failure = reason;
    }

    void Note(float x)
    {
        if (!float.IsFinite(x)) failure = "Nonfinite measurement";
        samples[count++] = x;
    }

    void Note(bool b) => Note(b ? 1f : 0f);
    void Note(Vector2 v) { Note(v.x); Note(v.y); }
    void Note(Vector3 v) { Note(v.x); Note(v.y); Note(v.z); }
    void Note(Quaternion v) { Note(v.x); Note(v.y); Note(v.z); Note(v.w); }
    void Note(Rect v) { Note(v.x); Note(v.y); Note(v.width); Note(v.height); }
    void End() => sections[stage++] = count;

    public Material finish, ink, film, peer;
    Material clone;
    int step;

    void Finish(Material m)
    {
        Note(m.GetFloat("_Glossiness"));
        Note(m.GetFloat(Shader.PropertyToID("_GlossMapScale")));
        Note(m.IsKeywordEnabled("_METALLICGLOSSMAP"));
        Note(m.IsKeywordEnabled("_SMOOTHNESS_TEXTURE_ALBEDO_CHANNEL_A"));
    }

    void Inspect(Material m)
    {
        Note(m.rawRenderQueue); Note(m.renderQueue);
        Note(m.doubleSidedGI); Note(m.enableInstancing);
        Note((int)m.globalIlluminationFlags);
        Note(m.IsKeywordEnabled("_EMISSION"));
        Note(m.IsKeywordEnabled("_NORMALMAP"));
        Note(m.IsKeywordEnabled("_UNDECLARED"));
        Note(m.GetTag("RenderType", false, "Missing") == "Overlay");
        Note(m.HasProperty("_Color")); Note(m.HasProperty("_MainTex"));
        Note(m.HasProperty("_Metallic")); Note(m.HasProperty("_RuntimeGain"));
        if (m.shader.FindPropertyIndex("_Color") >= 0)
        {
            var c = m.GetColor("_Color");
            Note(c.r); Note(c.g); Note(c.b); Note(c.a);
        }
        if (m.shader.FindPropertyIndex("_MainTex") >= 0)
        {
            Note(m.GetTextureScale("_MainTex")); Note(m.GetTextureOffset("_MainTex"));
        }
        if (m.shader.FindPropertyIndex("_Metallic") >= 0)
            Note(m.GetFloat("_Metallic"));
        Note(m.HasMatrix("_Room")); Note(m.HasMatrix(Shader.PropertyToID("_Room")));
        if (m.HasMatrix("_Room")) Note(m.GetMatrix("_Room").m11);
        Note(m.HasFloat("_RuntimeGain")); Note(m.HasInteger("_Index"));
        Note(m.HasVector("_Axis"));
        if (m.HasFloat("_RuntimeGain")) Note(m.GetFloat("_RuntimeGain"));
        if (m.HasInteger("_Index")) Note(m.GetInteger("_Index"));
        if (m.HasVector("_Axis")) Note(m.GetVector("_Axis").y);
        for (int type = 0; type <= 6; type++)
        {
            var keys = m.GetPropertyNames((MaterialPropertyType)type);
            Note(keys == null ? -1 : keys.Length);
            int found = 0;
            if (keys != null)
                for (int i = 0; i < keys.Length; i++)
                {
                    if (keys[i] == "_Color") found |= 1;
                    if (keys[i] == "_MainTex") found |= 2;
                    if (keys[i] == "_Metallic") found |= 4;
                    if (keys[i] == "_Axis") found |= 8;
                    if (keys[i] == "_RuntimeGain") found |= 16;
                    if (keys[i] == "_Index") found |= 32;
                    if (keys[i] == "_Room") found |= 64;
                    if (keys[i] == "_Bands") found |= 128;
                }
            Note(found);
        }
    }

    void Catalog(Shader shader)
    {
        Note(shader.subshaderCount); Note(shader.passCount);
        for (int i = 0; i < shader.subshaderCount; i++)
        {
            var passes = shader.GetPassCountInSubshader(i);
            Note(passes);
            Note(shader.FindSubshaderTagValue(i, new ShaderTagId("RenderType")).name == "Opaque");
            for (int j = 0; j < passes; j++)
            {
                var tag = shader.FindPassTagValue(i, j, new ShaderTagId("LightMode"));
                Note(tag.name == "ForwardBase"); Note(tag.name == "ShadowCaster");
            }
        }
        for (int j = 0; j < shader.passCount; j++)
            Note(shader.FindPassTagValue(j, new ShaderTagId("LightMode")).name == "ForwardBase");
        Note(shader.GetPropertyCount());
        for (int i = 0; i < shader.GetPropertyCount(); i++)
        {
            int id = shader.GetPropertyNameId(i);
            string key = shader.GetPropertyName(i);
            Note(shader.GetPropertyAttributes(i).Length);
            Check(Shader.PropertyIDToName(id) == key, "Name changed on lookup");
            Check(Shader.TryConvertPropertyIDToName(id, out string name) && name == key, "ID lookup failed");
            if (shader.GetPropertyType(i) == ShaderPropertyType.Int)
                Note(shader.GetPropertyDefaultIntValue(i));
        }
    }

    void Update()
    {
        if (complete) return;
        switch (step++)
        {
            case 0:
                Check(finish && film && ink && peer, "Missing authored material");
                break;
            case 1:
                finish.SetFloat("_RuntimeGain", .72f);
                finish.SetInteger("_Index", 67);
                finish.SetVector("_Axis", new Vector4(.25f, .5f, .75f, 1));
                finish.SetMatrix("_Room", Matrix4x4.Scale(new Vector3(3, 5, 7)));
                finish.SetFloatArray("_Bands", new[] { .2f, .5f, .8f });
                peer.SetFloat("_RuntimeGain", .33f);
                peer.SetMatrix("_Room", Matrix4x4.identity);
                break;
            case 2:
                finish.SetColor("_Color", new Color(.15f, .2f, .25f, 1));
                finish.SetTextureScale("_MainTex", new Vector2(.75f, .5f));
                finish.SetTextureOffset("_MainTex", new Vector2(-.3f, .9f));
                finish.EnableKeyword("_EMISSION");
                finish.EnableKeyword("_UNDECLARED");
                finish.enableInstancing = true;
                finish.doubleSidedGI = true;
                finish.globalIlluminationFlags = MaterialGlobalIlluminationFlags.BakedEmission;
                finish.renderQueue = 2768;
                break;
            case 3: ink.CopyMatchingPropertiesFromMaterial(finish); break;
            case 4: film.CopyMatchingPropertiesFromMaterial(finish); break;
            case 5: peer.CopyMatchingPropertiesFromMaterial(finish); break;
            case 6:
                finish.DisableKeyword("_EMISSION");
                finish.SetFloat("_Metallic", .68f);
                peer.CopyMatchingPropertiesFromMaterial(finish);
                break;
            case 7:
                finish.renderQueue = -1;
                peer.CopyMatchingPropertiesFromMaterial(finish);
                ink.renderQueue = 2168;
                break;
            case 8: ink.shader = finish.shader; break;
            case 9: ink.CopyPropertiesFromMaterial(finish); break;
            case 10:
                clone = new Material(ink);
                ink.SetFloat("_Metallic", .21f);
                Inspect(clone);
                break;
            case 11:
                Catalog(finish.shader); Catalog(film.shader);
                Destroy(clone);
                break;
            case 12:
                finish.SetFloat("_Glossiness", .125f);
                finish.SetFloat("_GlossMapScale", .875f);
                peer.SetFloat("_Glossiness", .75f);
                peer.SetFloat("_GlossMapScale", .25f);
                break;
            case 13:
                finish.EnableKeyword("_METALLICGLOSSMAP");
                finish.SetFloat("_Glossiness", .375f);
                peer.SetFloat("_GlossMapScale", .5f);
                break;
            case 14:
                peer.CopyMatchingPropertiesFromMaterial(finish);
                break;
            case 15:
                finish.DisableKeyword("_METALLICGLOSSMAP");
                finish.EnableKeyword("_SMOOTHNESS_TEXTURE_ALBEDO_CHANNEL_A");
                peer.SetFloat("_GlossMapScale", .625f);
                peer.EnableKeyword("_METALLICGLOSSMAP");
                break;
            case 16:
                var block = new MaterialPropertyBlock();
                block.SetFloat("_Glossiness", .1f);
                Note(block.HasFloat("_GlossMapScale"));
                Note(block.GetFloat("_GlossMapScale"));
                block.SetFloat("_GlossMapScale", .9f);
                block.SetColor("_Color", Color.red);
                block.SetColor("_BaseColor", Color.green);
                Note(block.GetFloat("_Glossiness"));
                Note(block.GetFloat("_GlossMapScale"));
                Note(block.GetColor("_Color").r);
                Note(block.GetColor("_BaseColor").g);
                Note(block.HasColor("_MainColor"));
                break;
            case 17:
                finish.DisableKeyword("_SMOOTHNESS_TEXTURE_ALBEDO_CHANNEL_A");
                clone = new Material(finish);
                clone.SetFloat("_Glossiness", .0625f);
                Finish(clone);
                Destroy(clone);
                complete = true;
                break;
        }
        Finish(finish); Finish(peer);
        Inspect(finish); Inspect(peer); Inspect(ink); Inspect(film);
        Check(film.shader != finish.shader, "Copy changed the destination shader");
        End();
    }
}
