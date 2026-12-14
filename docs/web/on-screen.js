// Each observer watches one game. Layout, focus or scrolling can move it
// out and back before the browser delivers the batch of visibility changes.
export function onScreen(element,change){
    const observer=new IntersectionObserver(records=>{
        if(records.length)change(records[records.length-1].isIntersecting);
    });
    observer.observe(element);
    return observer;
}
