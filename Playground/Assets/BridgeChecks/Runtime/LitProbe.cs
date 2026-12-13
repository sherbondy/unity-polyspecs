using UnityEngine;

namespace PolySpecs.Checks
{
    public sealed class LitProbe : MonoBehaviour
    {
        public MeshRenderer sample, sibling, flat;
        public int checks;

        public MeshRenderer switcher;
        public int variants, phase, types;
        Material changing;

        void Update()
        {
            if (!switcher) return;
            phase++;
            if (phase == 2)
            {
                var original = sample.sharedMaterial;
                changing = new Material(switcher.sharedMaterial);
                if (original.shader == changing.shader && changing.shader.name == "Universal Render Pipeline/Lit") variants++;
                if (changing.HasProperty("_BumpMap") && changing.HasFloat("_Smoothness") && !changing.IsKeywordEnabled("_NORMALMAP")) variants++;
                changing.CopyPropertiesFromMaterial(original);
                if (changing.IsKeywordEnabled("_NORMALMAP") && changing.HasTexture("_BumpMap") &&
                    changing.GetTexture("_BumpMap") == original.GetTexture("_BumpMap")) variants++;
                changing.renderQueue = 2010;
                if (changing.renderQueue == 2010 && original.renderQueue != 2010) variants++;
                changing.SetFloat("_BumpScale", .45f);
                switcher.sharedMaterial = changing;
            }
            else if (phase == 12)
            {
                changing.DisableKeyword("_NORMALMAP");
                changing.DisableKeyword("_EMISSION");
                if (!changing.IsKeywordEnabled("_NORMALMAP") && sample.sharedMaterial.IsKeywordEnabled("_NORMALMAP")) variants++;
                var props = new MaterialPropertyBlock();
                props.SetFloat("_Smoothness", .75f);
                props.SetInteger("_Quality", 3);
                if (props.HasFloat("_Smoothness") && props.HasInteger("_Quality") &&
                    props.GetInteger("_Quality") == 3 && !props.HasColor("_Quality")) variants++;
                if (!props.HasInt("_Quality") && !props.HasFloat("_Quality") &&
                    props.HasInt("_Smoothness") && !props.HasInteger("_Smoothness")) types++;
                props.SetFloat("_Level", .68f);
                props.SetColor("_WetTint", new Color(.5f,.25f,.75f,1));
                if (props.HasInt("_Level") && props.HasInteger("_Quality") && props.HasVector("_WetTint") &&
                    props.GetInteger("_Quality")==3 && props.GetFloat("_Level")==.68f &&
                    props.GetColor("_WetTint").b==.75f) types++;
                if (Mathf.Abs(props.GetVector("_WetTint").x-.214041f)<.001f) types++;
                if (changing.HasFloat("_Cull") && changing.HasColor("_SpecColor") && changing.HasVector("_BaseMap_ST") &&
                    changing.HasInt("_Smoothness") && !changing.HasInteger("_Smoothness") && !changing.HasFloat("_BumpMap")) types++;
                switcher.SetPropertyBlock(props);
                props.Clear();
                switcher.GetPropertyBlock(props);
                if (props.HasColor("_WetTint") && props.GetInteger("_Quality")==3 && props.GetFloat("_Level")==.68f) types++;
            }
            else if (phase == 24)
            {
                var a = Instantiate(changing);
                a.SetFloat("_BumpScale", .95f);
                changing.Lerp(changing, a, .5f);
                Destroy(a);
                if (Mathf.Abs(changing.GetFloat("_BumpScale") - .7f) < .001f) variants++;
                changing.EnableKeyword("_NORMALMAP");
                changing.EnableKeyword("_EMISSION");
                switcher.SetPropertyBlock(null);
                if (changing.shaderKeywords.Length > 0 && changing.IsKeywordEnabled("_EMISSION")) variants++;
            }
        }

        void Start()
        {
            var first = sample.sharedMaterial;
            if (first == sibling.sharedMaterial) checks++;
            if (first.HasProperty("_BumpMap") && first.GetTexture("_BumpMap") != null &&
                first.GetTexture("_OcclusionMap") != null && first.GetTexture("_MetallicGlossMap") != null) checks++;
            var material = sample.material;
            if (material != first && material.GetFloat("_BumpScale") == 1) checks++;
            material.SetFloat("_BumpScale", .65f);
            material.SetFloat("_Smoothness", .83f);
            material.SetFloat("_OcclusionStrength", .55f);
            if (sample.sharedMaterial.GetFloat("_BumpScale") == .65f && first.GetFloat("_BumpScale") == 1) checks++;
            var block = new MaterialPropertyBlock();
            block.SetColor("_EmissionColor", new Color(.25f,.5f,.75f,1));
            block.SetFloat("_BumpScale", 1.25f);
            block.SetFloat("_Smoothness", .35f);
            sibling.SetPropertyBlock(block);
            block.Clear();
            sibling.GetPropertyBlock(block);
            if (block.GetFloat("_BumpScale") == 1.25f && !sample.HasPropertyBlock()) checks++;
            material.SetTexture("_EmissionMap", first.GetTexture("_EmissionMap"));
            if (material.GetTexture("_EmissionMap") == first.GetTexture("_EmissionMap")) checks++;
            if (Mathf.Abs(flat.sharedMaterial.color.a - .45f) < .001f) checks++;
        }
    }
}
