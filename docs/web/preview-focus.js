// Keyboard focus and pointer hover share one ray. A scroll or a moving
// target can dispatch pointerleave without moving keyboard focus.
export function previewControls(){
    const controls=new Map();
    let active=null;
    return (button,preview,clear)=>{
        const show=()=>{
            if(button.hidden||button.disabled)return;
            active=button;
            preview();
        };
        controls.set(button,show);
        button.addEventListener('focus',show);
        button.addEventListener('pointerenter',show);
        button.addEventListener('pointerleave',()=>{
            if(active!==button||document.activeElement===button)return;
            active=null;
            clear();
            controls.get(document.activeElement)?.();
        });
        button.addEventListener('blur',()=>{
            if(active!==button)return;
            active=null;
            clear();
        });
    };
}
