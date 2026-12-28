// All four Unity cell layouts in grid-local coordinates. Hexagonal rows
// use an odd-row offset. Fractional coordinates retain their row's offset.
function polyGrid(M,S){
    const {v,ar,vec,add,mul,div,scale,copy}=M;
    const orders=['xyz','xzy','yxz','yzx','zxy','zyx'];
    function swizzle(i,p,invert=false){
        const names=orders[invert?(i===3?4:i===4?3:i):i];
        if(!names)throw S.exception('Invalid cell swizzle');
        return v(p[names[0]],p[names[1]],p[names[2]]);
    }
    function attach(n,data){
        if(n.grid)return null;
        const g=n.grid=S.attach(n,'Grid');
        if(!data)data=serialize(fallback);
        g.cellSize=vec(data.cellSize);g.cellGap=vec(data.cellGap);
        g.cellLayout=data.cellLayout;g.cellSwizzle=data.cellSwizzle;
        g.$enabled=data.enabled!==false;
        if(S.tiles)S.tiles.invalidateGrid(g);
        return g;
    }
    function detach(g){
        const n=g.$node;
        if(n.grid!==g)return;
        // Invalidate before removing the owner. Nested grids keep their own cells.
        if(S.tiles)S.tiles.invalidateGrid(g);
        delete n.components.Grid;delete n.grid;g.$dead=true;
    }
    function serialize(g){
        return {cellSize:ar(g.cellSize),cellGap:ar(g.cellGap),cellLayout:g.cellLayout,cellSwizzle:g.cellSwizzle,enabled:g.$enabled};
    }
    function owner(node){
        for(let p=node;p;p=S.map[p.parent])if(p.grid)return p.grid;
        return null;
    }
    const fallback={cellSize:v(1,1,0),cellGap:v(),cellLayout:0,cellSwizzle:0};
    const center=g=>g.cellLayout===1?v():v(.5,.5,.5);
    function local(g,p){
        const size=g.cellSize,kind=g.cellLayout;
        let q=p;
        if(kind===1)q=v(p.x+.5*(Math.trunc(p.y)&1),p.y*.75,p.z);
        if(kind>=2)q=v((p.x-p.y)*.5,(p.x+p.y+(kind===3?p.z*size.z:0))*.5,p.z);
        return swizzle(g.cellSwizzle,mul(q,kind===1?size:add(size,g.cellGap)));
    }
    function hexCell(q){
        // Round axial coordinates on the plane x+y+z=0. Repair the
        // largest rounding error before converting to the offset grid.
        const r=q.y*4/3,u=q.x-r*.5,w=-u-r;
        let i=Math.round(u),j=Math.round(r);
        const a=Math.abs(i-u),b=Math.abs(j-r),c=Math.abs(Math.round(w)-w);
        if(a>b&&a>c)i=-j-Math.round(w);
        else if(b>c)j=-i-Math.round(w);
        return v(i+Math.floor(j*.5),j,Math.round(q.z));
    }
    function cells(g,p,integer){
        const size=g.cellSize,kind=g.cellLayout;
        let q=div(swizzle(g.cellSwizzle,p,true),kind===1?size:add(size,g.cellGap));
        if(kind===1){
            if(integer)return hexCell(q);
            const y=q.y*4/3;
            return v(q.x-.5*(Math.trunc(y)&1),y,q.z);
        }
        if(kind>=2){
            const h=q.y-(kind===3?q.z*size.z*.5:0);
            q=v(h+q.x,h-q.x,q.z);
        }
        if(!integer)return q;
        const floor=n=>Math.floor(Math.fround(n));
        return v(floor(q.x),floor(q.y),floor(q.z));
    }
    function bounds(g,p,d){
        const kind=g.cellLayout,size=g.cellSize;
        let c=local(g,p),span=size;
        if(d){
            c=local(g,add(p,scale(d,.5)));
            if(kind===1){
                const w=d.y>1?.5:0;
                span=mul(size,v(d.x+w,d.y*.75+.25,d.z));
                c=swizzle(g.cellSwizzle,mul(size,v(p.x+(d.x-1+w)*.5+(w?0:(Math.trunc(p.y)&1)*.5),.75*(p.y+(d.y-1)*.5),p.z+d.z*.5)));
            }else{
                const xy=(d.x+d.y)*.5;
                const pitch=add(size,g.cellGap);
                // Z-as-Y spans the elevation of the last included slice.
                span=mul(pitch,kind>=2?v(xy,xy+(kind===3?(d.z-1)*size.z:0),d.z):d);
                if(kind===3)c=add(c,swizzle(g.cellSwizzle,v(0,(d.z*.5-1)*size.z*pitch.y*.5)));
            }
        }
        span=swizzle(g.cellSwizzle,span);
        const extents=scale(span,.5);
        return {center:c,size:span,extents,min:M.sub(c,extents),max:add(c,extents)};
    }
    function call(type,name,x,args){
        const [a,b]=args;
        if(name==='Swizzle'||name==='InverseSwizzle')return swizzle(a,b,name==='InverseSwizzle');
        const node=x.$node,g=owner(node)||fallback;
        if(name.startsWith('get_'))return copy(g[name.slice(4)]);
        if(name.startsWith('set_')){
            g[name.slice(4)]=copy(a);
            if(name==='set_cellSize'||name==='set_cellGap')
                for(const k of ['x','y','z'])g.cellGap[k]=Math.max(g.cellGap[k],-Math.abs(g.cellSize[k]));
            if(S.tiles)S.tiles.invalidateGrid(g);
            return;
        }
        switch(name){
            case 'GetLayoutCellCenter':return center(g);
            case 'GetBoundsLocal':return bounds(g,a,b);
            case 'CellToLocal':case 'CellToLocalInterpolated':return local(g,a);
            case 'CellToWorld':return S.project(node,local(g,a));
            case 'WorldToCell':return cells(g,S.project(node,a,true),true);
            case 'LocalToCell':case 'LocalToCellInterpolated':return cells(g,a,name==='LocalToCell');
            case 'WorldToLocal':return S.project(node,a,true);
            case 'LocalToWorld':return S.project(node,a);
            case 'GetCellCenterLocal':case 'GetCellCenterWorld':{
                const p=local(g,add(a,x.tileAnchor||center(g)));
                return name==='GetCellCenterWorld'?S.project(node,p):p;
            }
        }
        throw Error(type+'.'+name);
    }
    return {attach,detach,serialize,owner,local,center,bounds,cells,call,fallback,swizzle};
}
