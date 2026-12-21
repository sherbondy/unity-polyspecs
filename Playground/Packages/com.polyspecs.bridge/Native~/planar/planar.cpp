#include "planar.hpp"
#include <box2d/box2d.h>
#include <algorithm>
#include <array>
#include <cmath>
#include <cstring>
#include <unordered_map>
#include <unordered_set>
#include <vector>

namespace ps::planar {
namespace {
using Id=uint32_t;
constexpr int maxActors=4096, maxFixtures=16384, maxPairs=65536;
constexpr int actorWidth=20, fixtureWidth=21, header=21, jointWidth=30;
constexpr Id maxId=0xffffff;
constexpr size_t maxWords=header+2+maxFixtures+maxActors*(actorWidth+jointWidth)+maxFixtures*(fixtureWidth+16+11)+4+11*maxPairs;
constexpr int badInput=-1, invalidGeometry=-2, exhausted=-3, unstable=-4;
using Bytes=std::span<std::uint8_t>;

// All geometry and identifiers are validated before changing the world.
// Packets contain numbers only. Neither side sends pointers or object handles.
bool integer(double n,int lo,int hi) {
    return std::isfinite(n) && n>=lo && n<=hi && int(n)==n;
}
bool scalar(double n,double lo=0,double hi=1e6) {
    return std::isfinite(n)&&n>=lo&&n<=hi;
}
bool finitePair(const double* p) {
    return scalar(p[0],-1e6)&&scalar(p[1],-1e6);
}
b2Vec2 xy(const double* p){return {float(p[0]),float(p[1])};}
float mix(float a,float b,int rule) {
    switch(rule){
    case 0:return (a+b)*.5f;
    case 1:return std::sqrt(a*b);
    case 2:return a*b;
    case 3:return std::min(a,b);
    default:return std::max(a,b);
    }
}
// Never pass a concave, collapsed or clockwise hull to Box2D. Keep the
// original winding, support planes and vertex indices of a valid hull.
bool validateShape(const double* p,int n) {
    for(int i=0;i<n;i++)if(!finitePair(p+2*i))return false;
    if(n==1)return true;
    if(n==2)return (xy(p+2)-xy(p)).LengthSquared()>1e-10f;
    float area=0;
    const b2Vec2 pivot=xy(p);
    for(int i=0;i<n;i++){
        const b2Vec2 a=xy(p+2*i),b=xy(p+2*((i+1)%n));
        const b2Vec2 edge=b-a;
        if(edge.LengthSquared()<1e-10f)return false;
        for(int j=0;j<n;j++)if(b2Cross(edge,xy(p+2*j)-a)<-1e-8f)return false;
        area+=b2Cross(a-pivot,b-pivot);
    }
    return area>2*b2_epsilon;
}
struct Surface {
    Id id{},owner{};
    int proxy=0,cell=-1;
    bool compound=false;
    int layer=0,priority=0,friction=1,bounce=4;
    Id mask=0,include=0,exclude=0,send=~Id(0),receive=~Id(0);
    int admits(int other) const{
        const Id bit=Id(1)<<other;
        return exclude&bit?-1:include&bit?1:0;
    }
};
Surface& get(b2Fixture* f){
    return *reinterpret_cast<Surface*>(f->GetUserData().pointer);
}
struct Actor {
    b2Body* body=nullptr;
    std::vector<Surface> fixtures;
    float mass=0, inertia=0;
    b2Vec2 center{0,0};
    unsigned update=0;
};
struct Point {
    uint32_t key=0;
    b2Vec2 p{0,0},velocity{0,0};
    float gap=0,normal=0,tangent=0;
};
struct Snapshot {
    int born=0;
    uint64_t generation=0;
    bool through=false,shallow=false;
    Point points[2];
    unsigned update=0;
    int count=0;
};
uint64_t pairKey(Id a,Id b){return (uint64_t(std::min(a,b))<<32)|std::max(a,b);}
struct ContactData : b2ContactFilter, b2ContactListener {
    unsigned stamp=0;
    float threshold=1,contactThreshold=0;
    std::unordered_set<uint64_t> ignored;
    std::unordered_map<b2Contact*,Snapshot> reports;
    bool ShouldCollide(b2Fixture* a,b2Fixture* b) override {
        const auto& x=get(a);
        const auto& y=get(b);
        if(!ignored.empty()&&ignored.count(pairKey(x.owner,y.owner)))return false;
        const int l=x.admits(y.layer),r=y.admits(x.layer);
        if(!l&&!r)return (x.mask&(Id(1)<<y.layer))!=0;
        if(!l||!r||l==r)return (l?l:r)>0;
        return x.priority>y.priority?l>0:x.priority<y.priority&&r>0;
    }
    // Platform and conveyor rules are supplied in collider order, since
    // compound fixtures share an owner and may point at a parent effector.
    // Force accumulation and random variation remain on the script side.
    struct Rule {
        Id id,mask;
        int flags;
        double upX,upY,threshold,side;
        int assigned;
    };
    struct Group {
        bool blocked=false;
        std::unordered_map<b2Contact*,uint64_t> members;
    };
    using Rules=std::unordered_map<Id,std::vector<Rule>>;
    Rules rules;
    std::unordered_map<Id,std::unordered_map<b2Body*,Group>> groups;
    int revision=0;
    uint64_t generation=0;
    void effect(b2Contact* c,Snapshot& state,const Surface& self,b2Fixture* other,
                const b2Vec2& normal,int sign) {
        const auto entries=rules.find(self.owner);
        if(entries==rules.end())return;
        const auto bit=Id(1)<<get(other).layer;
        for(const Rule& r:entries->second){
            if(!(r.mask&bit))continue;
            if(r.flags&1){
                if(state.born!=revision&&r.assigned!=revision)continue;
            }else{
                const double dot=sign*(normal.x*r.upX+normal.y*r.upY);
                if(r.flags&2){
                    bool pass=state.through||dot+1e-6<r.threshold;
                    if(r.flags&4){
                        auto& g=groups[r.id][other->GetBody()];
                        if(pass&&!g.blocked){
                            g.blocked=true;
                            for(const auto& [contact,serial]:g.members){
                                // Substeps may already have ended and pooled that contact.
                                const auto it=reports.find(contact);
                                if(it!=reports.end()&&it->second.generation==serial)
                                    contact->SetEnabled(false);
                            }
                        }
                        g.members[c]=state.generation;
                        pass=g.blocked;
                    }
                    if(pass){state.through=true;c->SetEnabled(false);continue;}
                }
                if(std::abs(dot)>r.side+1e-6)continue;
            }
            if(!(r.flags&8))c->SetFriction(0);
            if(!(r.flags&16))c->SetRestitution(0);
        }
    }
    void BeginContact(b2Contact* c) override {
        reports.erase(c);
        if(c->GetFixtureA()->IsSensor()||c->GetFixtureB()->IsSensor())return;
        auto& state=reports[c];
        state.born=revision;
        state.generation=++generation;
    }
    void EndContact(b2Contact* c) override {reports.erase(c);}
    void PreSolve(b2Contact* c,const b2Manifold*) override {
        auto* a=c->GetFixtureA();
        auto* b=c->GetFixtureB();
        const auto& x=get(a);
        const auto& y=get(b);
        auto lock=[](b2Fixture* f,const Surface& self,const Surface& other)->uint8_t{
            if(!(self.receive&(Id(1)<<other.layer))||!(other.send&(Id(1)<<self.layer)))return 7;
            return f->GetBody()->polyLinearLocks;
        };
        c->polyLockA=lock(a,x,y);
        c->polyLockB=lock(b,y,x);
        c->SetRestitutionThreshold(threshold);
        c->SetRestitution(mix(a->GetRestitution(),b->GetRestitution(),std::max(x.bounce,y.bounce)));
        c->SetFriction(mix(a->GetFriction(),b->GetFriction(),std::max(x.friction,y.friction)));
        auto& info=reports[c];
        const auto old=info;
        b2WorldManifold ws{};
        c->GetWorldManifold(&ws);
        if(!rules.empty()){
            effect(c,info,x,b,ws.normal,1);
            effect(c,info,y,a,ws.normal,-1);
        }
        const auto* m=c->GetManifold();
        info.shallow=false;
        if(contactThreshold>0&&c->IsEnabled()&&m->pointCount>0){
            // Only an approaching continuous body against static geometry
            // uses this threshold. Project it onto the contact normal.
            const auto* bodyA=a->GetBody();
            const auto* bodyB=b->GetBody();
            const auto* moving=bodyA->GetType()==b2_staticBody?bodyB:
                               bodyB->GetType()==b2_staticBody?bodyA:nullptr;
            if(moving&&moving->IsBullet()){
                auto direction=moving->GetLinearVelocity();
                if(direction.Normalize()>0){
                    const float depth=contactThreshold*b2Dot(direction,ws.normal)*(moving==bodyA?1.f:-1.f);
                    info.shallow=depth>0&&ws.separations[0]>-depth&&(m->pointCount==1||ws.separations[1]>-depth);
                    if(info.shallow)c->SetEnabled(false);
                }
            }
        }
        info.update=stamp;
        info.count=m->pointCount;
        for(int i=0;i<m->pointCount;i++){
            auto& pt=info.points[i];
            pt.key=m->points[i].id.key;
            pt.p=ws.points[i];pt.gap=ws.separations[i];
            pt.velocity=b->GetBody()->GetLinearVelocityFromWorldPoint(pt.p)
                       -a->GetBody()->GetLinearVelocityFromWorldPoint(pt.p);
            pt.normal=pt.tangent=0;
            // A TOI solve may swap, replace or repeat either manifold point.
            if(old.update==stamp)for(int j=0;j<old.count;j++)if(old.points[j].key==pt.key){
                pt.normal=old.points[j].normal;
                pt.tangent=old.points[j].tangent;
                break;
            }
        }
    }
    void PostSolve(b2Contact* c,const b2ContactImpulse* impulse) override {
        const auto it=reports.find(c);
        if(it==reports.end())return;
        for(int i=0;i<impulse->count&&i<it->second.count;i++){
            Point& pt=it->second.points[i];
            pt.normal+=impulse->normalImpulses[i];
            pt.tangent+=impulse->tangentImpulses[i];
        }
    }
};
void fixture(b2Body& body,Surface& s,const double* src) {
    s.owner=Id(src[14]);s.proxy=int(src[15]);s.cell=int(src[16]);s.compound=(int(src[17])&1)!=0;
    s.id=Id(src[0]);s.layer=int(src[1]);s.mask=Id(int32_t(src[2]));
    s.send=Id(int32_t(src[19]));s.receive=Id(int32_t(src[20]));
    s.include=Id(int32_t(src[3]));s.exclude=Id(int32_t(src[4]));
    s.priority=int(src[5]);s.friction=int(src[6]);s.bounce=int(src[7]);
    b2FixtureDef d;
    d.userData.pointer=reinterpret_cast<uintptr_t>(&s);
    d.isSensor=src[8]!=0;
    d.density=float(src[9]);d.friction=float(src[10]);d.restitution=float(src[11]);
    d.restitutionThreshold=float(src[12]);
    const float radius=float(src[13]);
    const int n=int(src[18]);
    const double* pts=src+fixtureWidth;
    if(int(src[17])&16){
        b2CircleShape shape;
        shape.polyCapsule=true;shape.polyAxis[0]=xy(pts);shape.polyAxis[1]=xy(pts+2);
        shape.m_p=.5f*(shape.polyAxis[0]+shape.polyAxis[1]);
        shape.m_radius=radius;d.shape=&shape;body.CreateFixture(&d);
    }else if(n==1){
        b2CircleShape shape;shape.m_p=xy(pts);
        shape.m_radius=radius;d.shape=&shape;body.CreateFixture(&d);
    }else if(n==2){
        b2EdgeShape shape;shape.SetTwoSided(xy(pts),xy(pts+2));
        if(int(src[17])&4){shape.m_vertex0=xy(pts+4);shape.polyBefore=true;}
        if(int(src[17])&8){shape.m_vertex3=xy(pts+6);shape.polyAfter=true;}
        shape.m_radius=radius;d.shape=&shape;body.CreateFixture(&d);
    }else{
        b2PolygonShape shape;
        if((int(src[17])&2)&&n==4)shape.polyBoxBody=&body;
        shape.m_count=n;
        for(int i=0;i<n;i++){
            shape.m_vertices[i]=xy(pts+i*2);
            const auto edge=xy(pts+2*((i+1)%n))-shape.m_vertices[i];
            shape.m_normals[i]=b2Cross(edge,1.0f);
            shape.m_normals[i].Normalize();
        }
        shape.m_radius=radius;
        b2MassData mass{};
        shape.ComputeMass(&mass,1);
        shape.m_centroid=mass.center;
        d.shape=&shape;body.CreateFixture(&d);
    }
}
} // namespace
struct World::Impl {
    std::vector<double> input;
    std::vector<float> result;
    struct Link {
        b2JointType type;
        Id a,b;
        b2Joint* joint=nullptr;
    };
    std::vector<const double*> rows,jointRows,batch;
    std::unordered_set<Id> seenJoints;
    std::unordered_map<Id,Link> links;
    b2Body* ground=nullptr;
    std::unordered_set<Id> seen;
    std::unordered_map<Id,Actor> actors;
    std::vector<b2Body*> order;
    std::vector<b2Fixture*> retired;
    ContactData contacts;
    b2World world{{0,-9.81f}};

    Impl(){
        const b2BodyDef groundDef;
        ground=world.CreateBody(&groundDef);
        world.SetContactFilter(&contacts);
        world.SetContactListener(&contacts);
        world.SetAutoClearForces(false);
    }

    bool parse(const double* h,size_t capacity){
        if(capacity<header||!integer(h[0],3,8)||!integer(h[1],header,int(capacity))||
           !integer(h[2],0,maxActors)||!scalar(h[3],1e-8,1)||!finitePair(h+4)||
           !integer(h[6],1,128)||!integer(h[7],1,128)||!integer(h[8],1,128)||
           !integer(h[9],0,1))return false;
        for(int j=10;j<header;j++)if(!scalar(h[j]))return false;
        if(!integer(h[19],0,maxActors))return false;
        const int size=int(h[1]),count=int(h[2]);
        int offset=header,fixtures=0;
        seen.clear();rows.clear();
        for(int i=0;i<count;i++){
            if(size-offset<actorWidth)return false;
            const double* b=h+offset;
            offset+=actorWidth;
            if(!integer(b[0],1,maxId)||!seen.insert(Id(b[0])).second||
               !integer(b[1],0,255)||(int(b[1])&3)==3||!finitePair(b+2)||
               !scalar(b[4],-1e6)||!finitePair(b+5)||!scalar(b[7],-1e6)||
               !scalar(b[8],-1e10,1e10)||!scalar(b[9],-1e10,1e10)||!scalar(b[10],-1e10,1e10)||
               !scalar(b[11],-1e6)||!scalar(b[12])||!scalar(b[13])||
               !scalar(b[14],0,1e8)||!finitePair(b+15)||!scalar(b[17],0,1e16)||
               !integer(b[18],-1,maxFixtures)||!integer(b[19],0,INT32_MAX))return false;
            if((int(b[1])&3)==2&&b[14]<1e-6)return false;
            const int n=int(b[18]);
            if(n<0){
                const auto it=actors.find(Id(b[0]));
                if(it==actors.end())return false;
                fixtures+=int(it->second.fixtures.size());
            }else fixtures+=n;
            if(fixtures>maxFixtures)return false;
            for(int j=0;j<n;j++){
                if(size-offset<fixtureWidth)return false;
                const double* f=h+offset;
                offset+=fixtureWidth;
                if(!integer(f[0],1,maxId)||!integer(f[1],0,31)||
                   !integer(f[2],INT32_MIN,INT32_MAX)||!integer(f[3],INT32_MIN,INT32_MAX)||
                   !integer(f[4],INT32_MIN,INT32_MAX)||!integer(f[5],INT32_MIN,INT32_MAX)||
                   !integer(f[6],0,4)||!integer(f[7],0,4)||!integer(f[8],0,1)||
                   !scalar(f[9])||!scalar(f[10],0,1e3)||!scalar(f[11],0,1e3)||
                   !scalar(f[12])||!scalar(f[13])||!integer(f[14],1,maxId)||!integer(f[15],INT32_MIN,INT32_MAX)||
                   !integer(f[16],-1,maxFixtures)||!integer(f[17],0,31)||!integer(f[18],1,b2_maxPolygonVertices)||
                   !integer(f[19],INT32_MIN,INT32_MAX)||!integer(f[20],INT32_MIN,INT32_MAX))return false;
                const int vertices=int(f[18]);
                if(size-offset<2*vertices||!validateShape(h+offset,vertices))return false;
                if((int(f[17])&16)&&(vertices!=2||(int(f[17])&12)))return false;
                if((vertices==1||(int(f[17])&16))&&f[13]<=0)return false;
                offset+=vertices*2;
                if(int(f[17])&12){
                    if(vertices!=2||size-offset<4||!finitePair(h+offset)||!finitePair(h+offset+2))return false;
                    offset+=4;
                }
            }
            rows.push_back(b);
        }
        const int end=offset+jointWidth*int(h[19]);
        return end<=size&&parseJoints(int(h[19]),offset,end)&&parseFields(end,size);
    }
    // Version 4 adds current effector rules before the optional filter
    // block. Parse separately so a partial message cannot affect a later step.
    ContactData::Rules nextRules;
    int revision=0;
    float nextThreshold=0;
    bool parseFields(int offset,int size){
        nextRules.clear();
        revision=0;
        // Versions 5 and 6 extend 3 and 4 with the CCD depth, after
        // the joint block. Validate the entire packet before applying it.
        nextThreshold=0;
        if(input[0]>=5){
            if(offset>=size||!scalar(input[offset],0,1))return false;
            nextThreshold=float(input[offset++]);
        }
        retired.clear();
        if(input[0]>=7&&!parseRemovals(offset,size))return false;
        if(!(int(input[0])&1)){
            if(size-offset<2||!integer(input[offset],0,INT32_MAX)||!integer(input[offset+1],0,maxPairs))return false;
            revision=int(input[offset]);
            const int count=int(input[offset+1]);
            offset+=2;
            if(size-offset<9*count)return false;
            for(int i=0;i<count;i++,offset+=9){
                const double* t=input.data()+offset;
                if(!integer(t[0],1,maxId)||!integer(t[1],1,maxId)||!integer(t[2],INT32_MIN,INT32_MAX)||
                   !integer(t[3],0,31)||!scalar(t[4],-1,1)||!scalar(t[5],-1,1)||
                   !scalar(t[6],-1,1)||!scalar(t[7],-1,1)||!integer(t[8],-1,revision))return false;
                nextRules[Id(t[0])].push_back({Id(t[1]),Id(int32_t(t[2])),int(t[3]),t[4],t[5],t[6],t[7],int(t[8])});
            }
        }
        return parseFilters(offset,size);
    }


    // Optional tail after joints. Filter state is sparse, with one
    // metadata row per collider even if it has many concave parts.
    static constexpr int metadataWidth=11;
    std::unordered_map<Id,const double*> edits;
    std::unordered_set<uint64_t> exclusions;
    bool filters=false;
    // A pooled collider can disappear and return between packets. The
    // order of proxy release determines subsequent broad-phase pair order.
    // Only fixtures of departing or explicitly rebuilt actors may retire.
    // Resolve all ids before any mutation, including validation of the
    // remaining effector and filter blocks.
    bool parseRemovals(int& offset,int size){
        if(offset>=size||!integer(input[offset],1,maxFixtures))return false;
        const int count=int(input[offset++]);
        if(size-offset<count)return false;
        std::unordered_map<Id,b2Fixture*> eligible;
        auto index=[&](const Actor& actor){
            for(auto* f=actor.body->GetFixtureList();f;f=f->GetNext())
                if(!eligible.emplace(get(f).id,f).second)return false;
            return true;
        };
        for(const auto& [id,actor]:actors)if(!seen.count(id)&&!index(actor))return false;
        for(const auto* row:rows)if(row[18]>=0){
            auto it=actors.find(Id(row[0]));
            if(it!=actors.end()&&!index(it->second))return false;
        }
        for(int i=0;i<count;i++){
            const double id=input[offset++];
            if(!integer(id,1,maxId))return false;
            const auto it=eligible.find(Id(id));
            if(it==eligible.end())return false;
            retired.push_back(it->second);
            eligible.erase(it);
        }
        return true;
    }
    bool parseFilters(int offset,int size){
        filters=offset<size;
        if(!filters)return offset==size;
        const double* t=input.data()+offset;
        if(size-offset<2||!integer(t[0],0,maxPairs)||!integer(t[1],0,maxFixtures))return false;
        const int pairs=int(t[0]),n=int(t[1]);
        if(size-offset!=2+2*pairs+metadataWidth*n)return false;
        edits.clear();exclusions.clear();
        t+=2;
        for(int i=0;i<pairs;i++,t+=2){
            if(!integer(t[0],1,maxId)||!integer(t[1],1,maxId)||t[0]==t[1])return false;
            exclusions.insert(pairKey(Id(t[0]),Id(t[1])));
        }
        for(int i=0;i<n;i++,t+=metadataWidth){
            if(!integer(t[0],1,maxId)||!edits.emplace(Id(t[0]),t).second||
               !integer(t[1],INT32_MIN,INT32_MAX)||!integer(t[2],INT32_MIN,INT32_MAX)||
               !integer(t[3],INT32_MIN,INT32_MAX)||!integer(t[4],INT32_MIN,INT32_MAX)||
               !integer(t[5],INT32_MIN,INT32_MAX)||!integer(t[6],INT32_MIN,INT32_MAX)||
               !integer(t[7],0,4)||!integer(t[8],0,4)||!scalar(t[9],0,1e3)||!scalar(t[10],0,1e3))return false;
        }
        return true;
    }
    void refresh(){
        if(!filters)return;
        const bool pairsChanged=contacts.ignored!=exclusions;
        contacts.ignored.swap(exclusions);
        for(auto* b:order){
            for(auto* f=b->GetFixtureList();f;f=f->GetNext()){
                auto& s=get(f);
                const auto it=edits.find(s.owner);
                bool dirty=pairsChanged;
                if(it!=edits.end()){
                    const auto* t=it->second;
                    const auto mask=Id(int32_t(t[1])),include=Id(int32_t(t[2])),exclude=Id(int32_t(t[3]));
                    dirty|=mask!=s.mask||include!=s.include||exclude!=s.exclude||s.priority!=int(t[4]);
                    s.mask=mask;s.include=include;s.exclude=exclude;s.priority=int(t[4]);
                    s.send=Id(int32_t(t[5]));s.receive=Id(int32_t(t[6]));
                    s.friction=int(t[7]);s.bounce=int(t[8]);
                    f->SetFriction(float(t[9]));f->SetRestitution(float(t[10]));
                }
                if(dirty){f->Refilter();world.PolyRefresh();}
            }
        }
    }
    void sync(const double* p,bool create=false){
        const int flags=int(p[1]),n=int(p[18]);
        const b2BodyType type=b2BodyType(flags&3);
        const bool awake=flags&4,bullet=flags&8,fixed=flags&16,sleep=flags&32;
        const auto pose=xy(p+2),velocity=xy(p+5),center=xy(p+15);
        const float angle=float(p[4]),spin=float(p[7]),mass=float(p[14]),inertia=float(p[17]);
        Actor& row=actors[Id(p[0])];
        bool remass=n>=0;
        if(!row.body){
            b2BodyDef def;
            def.type=type;def.position=pose;def.angle=angle;
            def.awake=awake;def.bullet=bullet;def.fixedRotation=fixed;def.allowSleep=sleep;
            row.body=world.CreateBody(&def);
        }
        b2Body& body=*row.body;
        if(create){order.push_back(&body);return;}
        if(body.GetType()!=type){
            body.SetType(type);remass=true;
        }
        if(body.IsFixedRotation()!=fixed){body.SetFixedRotation(fixed);remass=true;}
        body.polyLinearLocks=uint8_t(flags>>6);
        body.SetBullet(bullet);
        body.SetSleepingAllowed(sleep);
        if(body.GetPosition()!=pose||body.GetAngle()!=angle)body.SetTransform(pose,angle);
        if(n>=0){
            // Destroy old fixtures before relocating their callback metadata.
            while(auto* f=body.GetFixtureList())body.DestroyFixture(f);
            row.fixtures.resize(n);
            const double* f=p+actorWidth;
            for(auto& s:row.fixtures){
                fixture(body,s,f);
                f+=fixtureWidth+int(f[18])*2+((int(f[17])&12)?4:0);
            }
        }
        if(type==b2_staticBody)return;
        body.SetGravityScale(float(p[11]));
        body.SetLinearDamping(float(p[12]));
        body.SetAngularDamping(float(p[13]));
        if(type==b2_dynamicBody&&(remass||row.mass!=mass||row.inertia!=inertia||row.center!=center)){
            b2MassData d{};
            d.mass=mass;d.center=center;
            const float shift=mass*b2Dot(center,center);
            d.I=(fixed||inertia+shift<=shift)?0:inertia+shift;
            body.SetMassData(&d);
            row.mass=mass;row.inertia=inertia;row.center=center;
        }
        if(body.GetLinearVelocity()!=velocity)body.SetLinearVelocity(velocity);
        if(body.GetAngularVelocity()!=spin)body.SetAngularVelocity(spin);
        if(body.IsAwake()!=awake)body.SetAwake(awake);
        if(type==b2_dynamicBody){
            if(p[8]||p[9])body.ApplyForceToCenter(xy(p+8),false);
            if(p[10])body.ApplyTorque(float(p[10]),false);
        }
    }

    // Each definition has a stable identity until Unity reconfigures its
    // anchors or connected bodies. Motor changes and moving targets keep
    // the same native joint and the accumulated warm-start impulses.
    bool parseJoints(int count,int offset,int size){
        if(size-offset!=jointWidth*count)return false;
        seenJoints.clear();jointRows.clear();
        for(int i=0;i<count;i++){
            const double* j=input.data()+offset+jointWidth*i;
            if(!integer(j[0],1,maxId)||!seenJoints.insert(Id(j[0])).second||
               !integer(j[1],1,11)||j[1]==4||j[1]==6||j[1]==10||
               !integer(j[2],0,maxId)||!integer(j[3],0,maxId)||j[2]==j[3]||
               (j[2]&&!seen.count(Id(j[2])))||(j[3]&&!seen.count(Id(j[3])))||
               !integer(j[4],0,1)||!finitePair(j+5)||!finitePair(j+7)||!scalar(j[9],-1e6)||
               !integer(j[10],0,1)||!scalar(j[11],-1e6)||!scalar(j[12],0,1e15)||
               !integer(j[13],0,1)||!finitePair(j+14)||!finitePair(j+16)||
               !scalar(j[18])||!scalar(j[19])||!scalar(j[20],0,3.41e38)||
               !scalar(j[21],0,1e15)||!scalar(j[22],0,1e15)||
               !scalar(j[23],0,1e15)||!scalar(j[24],0,1e15)||
               !finitePair(j+25)||!scalar(j[27],-1e6)||!scalar(j[28],0,1)||!integer(j[29],0,1))return false;
            const auto kind=b2JointType(int(j[1]));
            if(j[13]&&j[14]>j[15])return false;
            if(kind==e_distanceJoint&&(j[20]<j[19]||j[18]<=0))return false;
            if((kind==e_prismaticJoint||kind==e_wheelJoint)&&std::abs(xy(j+16).LengthSquared()-1)>.0001f)return false;
            if(kind==e_mouseJoint&&!j[3])return false;
            // Reject reuse with new endpoints before destroying any bodies.
            const auto old=links.find(Id(j[0]));
            if(old!=links.end()&&(old->second.type!=kind||old->second.a!=Id(j[2])||old->second.b!=Id(j[3])))return false;
            jointRows.push_back(j);
        }
        return true;
    }
    void syncJoints(){
        auto actor=[&](Id id){return id?actors.at(id).body:ground;};
        for(const auto* p:jointRows){
            const Id id=Id(p[0]);
            const auto type=b2JointType(int(p[1]));
            auto& record=links[id];
            b2Body* a=actor(Id(p[2]));
            b2Body* b=actor(Id(p[3]));
            const auto anchorA=xy(p+5),anchorB=xy(p+7);
            const float reference=float(p[9]),speed=float(p[11]),force=float(p[12]);
            const bool motor=p[10]!=0,limits=p[13]!=0;
            const float lo=float(p[14]),hi=float(p[15]);
            const b2Vec2 axis=xy(p+16);
            const float stiffness=float(p[21]),damping=float(p[22]);
            auto attach=[&](b2JointDef& d){
                d.bodyA=a;d.bodyB=b;d.collideConnected=p[4]!=0;
                record={type,Id(p[2]),Id(p[3]),world.CreateJoint(&d)};
            };
            auto anchors=[&](auto& d){d.localAnchorA=anchorA;d.localAnchorB=anchorB;};
            if(!record.joint){
                switch(type){
                case e_distanceJoint:{
                    b2DistanceJointDef d;anchors(d);
                    d.length=float(p[18]);d.minLength=float(p[19]);d.maxLength=float(p[20]);
                    d.stiffness=stiffness;d.damping=damping;attach(d);
                    break;
                }
                case e_mouseJoint:{
                    b2MouseJointDef d;
                    d.target=b->GetWorldPoint(anchorA);
                    d.maxForce=float(p[23]);d.stiffness=stiffness;d.damping=damping;
                    attach(d);
                    break;
                }
                case e_motorJoint:{
                    b2MotorJointDef d;
                    d.linearOffset=xy(p+25);d.angularOffset=float(p[27]);d.correctionFactor=float(p[28]);
                    d.maxForce=float(p[23]);d.maxTorque=float(p[24]);
                    attach(d);break;
                }
                case e_frictionJoint:{
                    b2FrictionJointDef d;anchors(d);d.maxForce=float(p[23]);d.maxTorque=float(p[24]);
                    attach(d);break;
                }
                case e_prismaticJoint:{
                    b2PrismaticJointDef d;anchors(d);
                    d.referenceAngle=reference;d.localAxisA=axis;
                    d.enableLimit=limits;d.lowerTranslation=lo;d.upperTranslation=hi;
                    d.enableMotor=motor;d.motorSpeed=speed;d.maxMotorForce=force;
                    attach(d);break;
                }
                case e_weldJoint:{
                    b2WeldJointDef d;anchors(d);
                    d.referenceAngle=reference;d.stiffness=stiffness;d.damping=damping;
                    attach(d);break;
                }
                case e_revoluteJoint:{
                    b2RevoluteJointDef d;anchors(d);
                    d.referenceAngle=reference;
                    d.enableLimit=limits;d.lowerAngle=lo;d.upperAngle=hi;
                    d.enableMotor=motor;d.motorSpeed=speed;d.maxMotorTorque=force;
                    attach(d);
                    static_cast<b2RevoluteJoint*>(record.joint)->polyAngularOnly=p[29]!=0;
                    break;
                }
                case e_wheelJoint:{
                    b2WheelJointDef d;anchors(d);
                    d.localAxisA=axis;d.enableLimit=limits;d.lowerTranslation=lo;d.upperTranslation=hi;
                    d.enableMotor=motor;d.motorSpeed=speed;d.maxMotorTorque=force;
                    attach(d);
                    auto* k=static_cast<b2WheelJoint*>(record.joint);
                    k->polyOmega=stiffness;k->polyRatio=damping;
                    break;
                }
                default:break;
                }
            }
            if(type==e_mouseJoint)static_cast<b2MouseJoint*>(record.joint)->SetTarget(xy(p+25));
            else if(type==e_prismaticJoint){
                auto* j=static_cast<b2PrismaticJoint*>(record.joint);
                j->EnableMotor(motor);j->SetMotorSpeed(speed);j->SetMaxMotorForce(force);
            }else if(type==e_wheelJoint){
                auto* j=static_cast<b2WheelJoint*>(record.joint);
                j->EnableMotor(motor);j->SetMotorSpeed(speed);j->SetMaxMotorTorque(force);
            }else if(type==e_revoluteJoint){
                auto* j=static_cast<b2RevoluteJoint*>(record.joint);
                j->EnableMotor(motor);j->SetMotorSpeed(speed);j->SetMaxMotorTorque(force);
            }
        }
    }
    void reactions(){
        for(const auto* p:jointRows){
            const auto& record=links.at(Id(p[0]));
            auto* j=record.joint;
            // Return impulses. The managed side applies the requested
            // inverse timestep, including GetReactionForce(customStep).
            const auto force=j->GetReactionForce(1);
            float drive=0;
            if(record.type==e_revoluteJoint)drive=static_cast<b2RevoluteJoint*>(j)->GetMotorTorque(1);
            if(record.type==e_wheelJoint)drive=static_cast<b2WheelJoint*>(j)->GetMotorTorque(1);
            if(record.type==e_prismaticJoint)drive=static_cast<b2PrismaticJoint*>(j)->GetMotorForce(1);
            result.insert(result.end(),{force.x,force.y,j->GetReactionTorque(1),drive});
        }
    }

    int simulate(){
        const auto* h=input.data();
        const auto dt=float(h[3]);
        world.SetGravity(xy(h+4));
        auto& s=world.settings;
        s.correction=float(h[10]);s.toiCorrection=float(h[11]);s.maxLinear=float(h[12]);
        s.translation=float(h[13]);s.rotation=float(h[14]);
        s.linearSleep=float(h[15]);s.angularSleep=float(h[16]);s.sleepTime=float(h[17]);
        s.maxAngular=float(h[20]);
        contacts.threshold=float(h[18]);contacts.contactThreshold=nextThreshold;contacts.stamp++;
        contacts.groups.clear();
        contacts.rules.swap(nextRules);
        contacts.revision=revision;
        order.clear();
        // Bodies removed by scene unload, deactivation, or an explicit layer
        // simulation leave this world. Do not rebuild unaffected islands.
        for(auto it=links.begin();it!=links.end();){
            if(seenJoints.count(it->first)){++it;continue;}
            world.DestroyJoint(it->second.joint);
            it=links.erase(it);
        }
        for(auto* f:retired)f->GetBody()->DestroyFixture(f);
        retired.clear();
        for(auto it=actors.begin();it!=actors.end();){
            if(seen.count(it->first)){++it;continue;}
            world.DestroyBody(it->second.body);
            it=actors.erase(it);
        }
        // Body order sets island seeds. Proxy insertion order is independent
        // of those seeds and affects which support point is clipped first.
        // Never reconstruct every fixture after a transform change.
        bool changed=false;
        for(const auto* b:rows){
            sync(b,true);
            if(b[18]>0)changed=true;
        }
        if(changed){
            batch=rows;
            std::stable_sort(batch.begin(),batch.end(),[](auto* a,auto* b){return a[19]<b[19];});
            for(const auto* b:batch)sync(b);
        }else for(const auto* b:rows)sync(b);
        refresh();
        syncJoints();
        const int count=int(h[8]);
        for(int i=0;i<count;i++){
            s.reuseContacts=i>0&&!int(h[9]);
            world.Step(dt/count,int(h[6]),int(h[7]));
            if(world.GetContactManager().polyOverflow)return exhausted;
        }
        world.ClearForces();
        result.clear();
        const bool fields=!(int(h[0])&1);
        result.reserve(2+7*order.size()+links.size()*4+size_t(world.GetContactCount())*(fields?23:21));
        result.push_back(float(order.size()));result.push_back(0);
        for(const auto* b:order){
            const auto p=b->GetPosition(),v=b->GetLinearVelocity();
            if(!p.IsValid()||!v.IsValid()||!std::isfinite(b->GetAngle())||!std::isfinite(b->GetAngularVelocity()))
                return unstable;
            result.insert(result.end(),{p.x,p.y,b->GetAngle(),v.x,v.y,b->GetAngularVelocity(),float(b->IsAwake())});
        }
        reactions();
        int pairs=0;
        for(auto* c=world.GetContactList();c;c=c->GetNext()){
            const auto it=contacts.reports.find(c);
            const Snapshot* data=it!=contacts.reports.end()?&it->second:nullptr;
            const bool disabled=!c->IsEnabled();
            if(disabled&&(!data||!data->shallow||h[0]<5))continue;
            auto* a=c->GetFixtureA();auto* b=c->GetFixtureB();
            const bool sensor=a->IsSensor()||b->IsSensor();
            // Queries use the final pose. Protocol 5+ can also report a
            // transient initial overlap in the unused sensor normal.x.
            bool early=false;
            if(sensor){
                early=!b2TestOverlap(a->GetShape(),c->GetChildIndexA(),b->GetShape(),c->GetChildIndexB(),
                                    a->GetBody()->GetTransform(),b->GetBody()->GetTransform());
                if(early&&(h[0]<5||!c->IsTouching()))continue;
            }else if(!c->IsTouching())continue;
            const int n=sensor?0:c->GetManifold()->pointCount;
            b2WorldManifold m{};
            m.normal.SetZero();
            if(n)c->GetWorldManifold(&m);
            ++pairs;
            result.insert(result.end(),{float(get(a).id),float(get(b).id),early?1.f:m.normal.x,m.normal.y,
                                         c->GetFriction(),c->GetRestitution(),float(disabled?-n:n)});
            if(fields&&n)result.insert(result.end(),{m.points[0].x,m.points[0].y});
            for(int j=0;j<n;j++){
                const auto& raw=c->GetManifold()->points[j];
                const Point* point=data&&data->count>j?&data->points[j]:nullptr;
                const auto pt=point?point->p:m.points[j];
                const b2Vec2 vel=point?point->velocity:b2Vec2{0,0};
                result.insert(result.end(),{pt.x,pt.y,point?point->gap:m.separations[j],vel.x,vel.y,
                                             disabled?0.f:(point?point->normal:raw.normalImpulse),
                                             disabled?0.f:(point?point->tangent:raw.tangentImpulse)});
            }
        }
        result[1]=float(pairs);
        for(float value:result)if(!std::isfinite(value))return unstable;
        return int(result.size());
    }
};

World::World():impl(std::make_unique<Impl>()){}
World::~World()=default;

int World::execute(std::span<const std::uint8_t> in,Bytes out){
    auto& state=*impl;
    if(!in.empty()){
        if(in.size()<sizeof(double)*header||in.size()%sizeof(double))return badInput;
        // JS may retain a larger capacity for the next message. Copy only
        // the used words, bounded by both the actual view and the budget.
        double used;
        std::memcpy(&used,in.data()+sizeof(double),sizeof(used));
        if(!integer(used,header,int(maxWords))||size_t(used)>in.size()/sizeof(double))return badInput;
        state.input.resize(size_t(used));
        std::memcpy(state.input.data(),in.data(),state.input.size()*sizeof(double));
        if(!state.parse(state.input.data(),state.input.size()))return invalidGeometry;
        const int status=state.simulate();
        if(status<0)return status;
    }
    // Empty input copies the last result after a short buffer. Never step
    // twice on a retry. The caller can reuse both arrays on subsequent ticks.
    const size_t bytes=state.result.size()*sizeof(float);
    if(bytes&&bytes<=out.size())std::memcpy(out.data(),state.result.data(),bytes);
    return int(state.result.size());
}
} // namespace ps::planar

// Box2D stores body edges in reverse order of registration. Match the
// Unity ordering of a decomposed collider without reordering unrelated
// pairs. Stable order matters before truncating the TOI island, too.
namespace {
using ps::planar::get;
using Key=std::array<int,4>;
Key fixtureKey(b2Fixture* f){
    const auto& s=get(f);
    return {f->GetBody()->GetType()==b2_staticBody?0:s.cell>=0?1:2,s.proxy,std::max(0,s.cell),int(s.id)};
}
bool compound(b2Fixture* a,b2Fixture* b){return get(a).compound||get(b).compound;}
using Keys=std::pair<Key,Key>;
Keys ordered(b2Fixture* a,b2Fixture* b){
    auto x=fixtureKey(a),y=fixtureKey(b);
    return y<x?Keys(y,x):Keys(x,y);
}
}
bool b2PolyFirst(b2Contact* a,b2Contact* b){
    if(!b||!compound(a->GetFixtureA(),a->GetFixtureB())||
       !compound(b->GetFixtureA(),b->GetFixtureB()))return false;
    // The world prepends new contacts. If two simultaneous impacts
    // compete for a body, let its earlier registration win. Sorting
    // the fixtures alone loses the age of an existing contact.
    const auto* a0=a->GetFixtureA()->GetBody();
    const auto* a1=a->GetFixtureB()->GetBody();
    const auto* b0=b->GetFixtureA()->GetBody();
    const auto* b1=b->GetFixtureB()->GetBody();
    if(a0==b0||a0==b1||a1==b0||a1==b1)return true;
    return ordered(a->GetFixtureA(),a->GetFixtureB())<ordered(b->GetFixtureA(),b->GetFixtureB());
}
void b2PolyPairs(b2Pair* pairs,int count,const b2DynamicTree& tree){
    struct Candidate{
        Keys keys;
        b2Pair pair;
    };
    // Broad-phase order can be arbitrary for newly discovered segments.
    // Keep interleaved pairs on other bodies in their original slots.
    // A sustained contact already has an ordering, even after a reversal.
    struct Batch {
        std::vector<int> slots;
        std::vector<std::pair<int,b2Pair>> items;
    };
    std::unordered_map<uint64_t,Batch> segments;
    std::vector<int> slots;
    std::vector<Candidate> changed;
    for(int i=0;i<count;i++){
        auto pair=pairs[i];
        auto* a=static_cast<b2FixtureProxy*>(tree.GetUserData(pair.proxyIdA))->fixture;
        auto* b=static_cast<b2FixtureProxy*>(tree.GetUserData(pair.proxyIdB))->fixture;
        if(!compound(a,b)){
            // A pair of polygon cells can enter the tree from either
            // end. Preserve the player's fixture orientation. Swapping
            // the arguments also changes single-precision contact math.
            const auto& x=get(a);
            const auto& y=get(b);
            if(x.cell>=0&&y.cell>=0&&x.proxy>0&&y.proxy>0&&
               a->GetType()==b2Shape::e_polygon&&b->GetType()==b2Shape::e_polygon){
                if(x.proxy>y.proxy)std::swap(pairs[i].proxyIdA,pairs[i].proxyIdB);
                continue;
            }
            const bool first=a->GetType()==b2Shape::e_edge;
            if(!first&&b->GetType()!=b2Shape::e_edge)continue;
            auto* edge=first?a:b;
            auto* body=first?b:a;
            if(edge->GetBody()->GetType()!=b2_staticBody)continue;
            const auto& f=get(edge);
            if(f.cell<0||get(body).cell>=0)continue;
            auto& segment=segments[(uint64_t(f.owner)<<32)|get(body).id];
            segment.slots.push_back(i);
            segment.items.emplace_back(f.cell,pair);
            continue;
        }
        slots.push_back(i);
        if(fixtureKey(b)<fixtureKey(a))std::swap(pair.proxyIdA,pair.proxyIdB);
        changed.push_back({ordered(a,b),pair});
    }
    for(auto& [id,segment]:segments){
        if(segment.slots.size()<2)continue;
        std::stable_sort(segment.items.begin(),segment.items.end(),
            [](const auto& a,const auto& b){return a.first<b.first;});
        for(size_t i=0;i<segment.slots.size();i++)pairs[segment.slots[i]]=segment.items[i].second;
    }
    std::stable_sort(changed.begin(),changed.end(),[](auto& a,auto& b){return a.keys<b.keys;});
    for(size_t i=0;i<slots.size();i++)pairs[slots[i]]=changed[i].pair;
}
void b2PolyCells(b2Contact** contacts,int count){
    for(int i=0;i<count;){
        const auto& a=get(contacts[i]->GetFixtureA());
        const auto& b=get(contacts[i]->GetFixtureB());
        int end=i+1;
        if(a.cell>=0||b.cell>=0){
            while(end<count&&a.owner==get(contacts[end]->GetFixtureA()).owner&&
                  b.owner==get(contacts[end]->GetFixtureB()).owner)end++;
            // A rolling contact traverses adjacent, co-directed edges in
            // lifetime order. At a corner, on a moving edge, or against a
            // decomposed body, retain the discrete cell order instead.
            auto rolling=[&](bool left){
                auto fixture=[&](int index){
                    return left?contacts[index]->GetFixtureA():contacts[index]->GetFixtureB();
                };
                const auto* f=fixture(i);
                if(f->GetType()!=b2Shape::e_edge||f->GetBody()->GetType()!=b2_staticBody||
                   (left?b:a).cell>=0)return false;
                const auto* first=static_cast<const b2EdgeShape*>(f->GetShape());
                const auto axis=first->m_vertex2-first->m_vertex1;
                const int cell=(left?a:b).cell;
                for(int j=i+1;j<end;j++){
                    auto* next=fixture(j);
                    if(next->GetType()!=b2Shape::e_edge||std::abs(cell-get(next).cell)>1)return false;
                    const auto* shape=static_cast<const b2EdgeShape*>(next->GetShape());
                    if(b2Dot(axis,shape->m_vertex2-shape->m_vertex1)<=0)return false;
                }
                return true;
            };
            if(end>i+1&&!rolling(true)&&!rolling(false))std::stable_sort(contacts+i,contacts+end,[](b2Contact* x,b2Contact* y){
                const int ax=get(x->GetFixtureA()).cell,ay=get(y->GetFixtureA()).cell;
                return ax==ay?get(x->GetFixtureB()).cell>get(y->GetFixtureB()).cell:ax>ay;
            });
        }
        i=end;
    }
}
// Two-vertex distance proxy with a circular skin. The fixture remains a
// single Box2D contact, including when both endpoints touch the same face.
// Use double precision for feature selection as in capsules2D.js, then
// publish the local manifold in the solver's single-precision format.
namespace {
struct Vec {
    double x,y;
    Vec(double u=0,double v=0):x(u),y(v){}
    Vec(const b2Vec2& p):x(p.x),y(p.y){}
    Vec operator-(Vec p) const{return {x-p.x,y-p.y};}
    Vec operator+(Vec p) const{return {x+p.x,y+p.y};}
    Vec operator*(double s) const{return {x*s,y*s};}
    double dot(Vec p) const{return x*p.x+y*p.y;}
    double length() const{return std::sqrt(dot(*this));}
    b2Vec2 out() const{return {float(x),float(y)};}
};
Vec closest(Vec a,Vec b,Vec p){
    const auto d=b-a;
    const auto sq=d.dot(d);
    return sq>0?a+d*std::clamp((p-a).dot(d)/sq,0.,1.):a;
}
void rounded(b2Manifold& m,Vec a,Vec b,uint32_t key){
    m.type=b2Manifold::e_circles;
    m.localNormal.SetZero();m.localPoint=a.out();
    m.pointCount=1;
    m.points[0].localPoint=b.out();m.points[0].id.key=key;
}
}
void b2PolyCapsule(b2Manifold* result,const b2Shape* left,const b2Transform& xa,
                   const b2CircleShape* right,const b2Transform& xb){
    constexpr double eps=1e-8,tie=1e-14;
    b2Manifold& m=*result;
    m.pointCount=0;
    const double radius=double(left->m_radius)+right->m_radius;
    Vec av[b2_maxPolygonVertices];
    int n=2;
    const b2EdgeShape* edge=nullptr;
    if(left->GetType()==b2Shape::e_circle){
        const auto* a=static_cast<const b2CircleShape*>(left);
        if(!a->polyCapsule||!right->polyCapsule){
            const bool first=a->polyCapsule;
            const auto* cap=first?a:right;
            const auto* ball=first?right:a;
            const Vec p=b2MulT(first?xa:xb,b2Mul(first?xb:xa,ball->m_p));
            const Vec q=closest(cap->polyAxis[0],cap->polyAxis[1],p);
            if((q-p).dot(q-p)<=radius*radius)
                rounded(m,first?q:Vec(ball->m_p),first?Vec(ball->m_p):q,1);
            return;
        }
        av[0]=a->polyAxis[0];av[1]=a->polyAxis[1];
    }else if(left->GetType()==b2Shape::e_polygon){
        const auto* a=static_cast<const b2PolygonShape*>(left);
        n=a->m_count;
        for(int i=0;i<n;i++)av[i]=a->m_vertices[i];
    }else{
        edge=static_cast<const b2EdgeShape*>(left);
        av[0]=edge->m_vertex1;av[1]=edge->m_vertex2;
    }
    const auto outside=[&](int i,Vec p){
        if(!edge)return false;
        if(!i&&edge->polyBefore)return (p-av[0]).dot(av[0]-edge->m_vertex0)<0;
        if(i&&edge->polyAfter)return (p-av[1]).dot(Vec(edge->m_vertex3)-av[1])>0;
        return false;
    };
    const auto xf=b2MulT(xa,xb);
    const Vec bv[2]={b2Mul(xf,right->polyAxis[0]),b2Mul(xf,right->polyAxis[1])};
    Vec axis=bv[1]-bv[0];
    const auto length=axis.length();
    if(length<eps)return;
    axis=axis*(1/length);
    double depth=-INFINITY;
    int side=0,index=0,other=0;
    Vec normal{};
    for(int i=0;i<n;i++){
        const auto p=av[i],d=av[(i+1)%n]-p;
        const auto len=d.length();
        if(len<eps)continue;
        const Vec face{d.y/len,-d.x/len};
        const double sep=std::min((bv[0]-p).dot(face),(bv[1]-p).dot(face));
        if(sep>radius)return;
        if(sep>depth){depth=sep;index=i;normal=face;}
    }
    for(int sign:{1,-1}){
        const Vec face{axis.y*sign,-axis.x*sign};
        double hi=-INFINITY;
        int k=0;
        for(int i=0;i<n;i++){
            const double d=face.dot(av[i]);
            if(d>hi){hi=d;k=i;}
        }
        const auto sep=face.dot(bv[0])-hi;
        if(sep>radius)return;
        if(sep>depth+tie){depth=sep;side=1;index=k;normal=face;}
    }
    for(int j=0;j<2;j++)for(int i=0;i<n;i++){
        const Vec p=av[i],d=bv[j]-p;
        if(d.dot(axis)*(j?1:-1)>eps)continue;
        if(d.dot(av[(i+n-1)%n]-p)>eps||d.dot(av[(i+1)%n]-p)>eps)continue;
        const double sep=d.length();
        if(sep>radius)return;
        if(sep>depth+tie&&sep>eps){depth=sep;side=2;index=i;other=j;}
    }
    if(side==2){
        if(!outside(index,bv[other]))rounded(m,av[index],right->polyAxis[other],256+index*2+other);
        return;
    }
    Vec p,q,l,h,u,w;
    if(!side){
        p=av[index];q=av[(index+1)%n];l=bv[0];h=bv[1];
        u=right->polyAxis[0];w=right->polyAxis[1];
        m.type=b2Manifold::e_faceA;
        m.localNormal=normal.out();m.localPoint=p.out();
    }else{
        p=bv[0];q=bv[1];l=av[index];
        if(outside(index,closest(p,q,l)))return;
        const auto lo=av[(index+n-1)%n],hi=av[(index+1)%n];
        auto slope=[&](Vec v){const auto d=l-v;const auto len=d.length();return len?d.dot(normal)/len:0.;};
        h=slope(lo)<slope(hi)?lo:hi;
        u=l;w=h;
        normal=normal*(-1);
        m.type=b2Manifold::e_faceB;
        m.localNormal=b2MulT(xf.q,normal.out());m.localPoint=right->polyAxis[0];
    }
    const auto d=q-p;
    const double sq=d.dot(d),s=(l-p).dot(d),t=(h-l).dot(d);
    double start=0,end=1;
    if(std::abs(t)<eps){
        if(s< -eps||s>sq+eps)return;
    }else{
        const auto a=-s/t,b=(sq-s)/t;
        start=std::max(0.,std::min(a,b));end=std::min(1.,std::max(a,b));
        if(start>end+eps)return;
    }
    const double base=(l-p).dot(normal),change=(h-l).dot(normal);
    auto emit=[&](double at,int slot){
        if(base+change*at>radius+eps)return;
        auto& point=m.points[m.pointCount++];
        point.localPoint=(u+(w-u)*at).out();
        point.id.key=1+64*side+index*2+slot;
    };
    if(std::abs(t)*(end-start)<1e-5*std::sqrt(sq))emit(change<0?end:start,int(change<0));
    else{emit(start,0);emit(end,1);}
}
