function reveal(){
    const release=document.getElementById(location.hash.slice(1));
    if(release?.matches('details[data-release]')){
        release.open=true;
        release.scrollIntoView({block:'start'});
    }
}
window.addEventListener('hashchange',reveal);
reveal();
