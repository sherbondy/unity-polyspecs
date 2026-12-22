// PolySpecs changes only this world's effective pair rule. Reconsider
// existing static and sleeping pairs as well as objects moving next step.
void psCore2DSetRule(b2WorldId id,unsigned mode)
{
    static unsigned modes[4]={0,1,2,3};
    b2World* world=b2GetWorldFromId(id);
    void* value=mode?&modes[mode]:NULL;
    if(world->userData==value)return;
    world->userData=value;
    for(int i=0;i<world->shapes.count;i++){
        b2Shape* shape=b2Array_Get(world->shapes,i);
        if(shape->id!=B2_NULL_INDEX)b2ResetProxy(world,shape,false);
    }
}

// Switch roles without changing the shape ID. Preserve sensor-end records
// and repair the solver's dense sensor table before refreshing broadphase.
void psCore2DSetTrigger(b2ShapeId id,int trigger)
{
    b2World* world=b2GetWorldLocked(id.world0);
    b2Shape* shape=b2GetShape(world,id);
    if((shape->sensorIndex!=B2_NULL_INDEX)==(trigger!=0))return;
    if(trigger){
        b2Sensor next={0};
        next.shapeId=shape->id;
        b2Array_CreateN(next.hits,4);
        b2Array_CreateN(next.overlaps1,16);
        b2Array_CreateN(next.overlaps2,16);
        shape->sensorIndex=world->sensors.count;
        b2Array_Push(world->sensors,next);
    }else{
        b2DestroySensor(world,shape);
        shape->sensorIndex=B2_NULL_INDEX;
    }
    b2ResetProxy(world,shape,false);
}

// Unity preserves a loop's extra closing edge even when the author
// repeats the first vertex. Use the chain construction path for it.
// The finite point and ownership checks run before this call.
b2ShapeId psCore2DClosingEdge(b2BodyId body,const b2ShapeDef* def,const b2ChainSegment* edge)
{
    return b2CreateShape(body,def,edge,b2_chainSegmentShape);
}

bool psCore2DMoveClosingEdge(b2ShapeId id,const b2ChainSegment* edge)
{
    b2World* world=b2GetWorldLocked(id.world0);
    if(!world)return false;
    b2Shape* shape=b2GetShape(world,id);
    if(shape->type!=b2_chainSegmentShape||shape->chainSegment.chainId!=B2_NULL_INDEX)return false;
    shape->chainSegment=*edge;
    shape->aabbMargin=b2ComputeShapeMargin(shape);
    b2ResetProxy(world,shape,true);
    return true;
}
