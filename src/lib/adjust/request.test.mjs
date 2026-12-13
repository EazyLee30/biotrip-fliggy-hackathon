import assert from 'node:assert/strict';
import { test } from 'node:test';
import { adjustmentScope, validateAdjustmentRequest } from './request.ts';
import { applyAdjustments } from './apply.ts';
const journey = {id:'trip-1',version:2,status:'active',draft:{trip:{departureDate:'2026-10-12',returnDate:'2026-10-12',destinationTimezone:'Asia/Tokyo'}},plan:{source:'live',retrievedAt:'2026-10-01T00:00:00Z',plan:{itinerary:[{id:'activity-before',date:'2026-10-12',time:'12:00',name:'午餐',detail:'',fixed:false},{id:'activity-walk',date:'2026-10-12',time:'15:00',name:'公园',detail:'',fixed:false,durationMin:90},{id:'activity-booking',date:'2026-10-12',time:'18:00',name:'预约',detail:'',fixed:true}],places:[],adjustments:[]}}};
const now=new Date('2026-10-12T05:30:00Z');
const raw=()=>({mode:'adjust',journeyId:journey.id,expectedVersion:2,consent:true,includeWhoop:false,includeMemory:false,stance:'save',checkIn:{fatigue:4,stress:null,tags:['legs_tired']},scope:{date:'2026-10-12',fromTime:'14:29',throughDate:'2026-10-12'}});
test('scope follows destination time and clamps browser time forward',()=>{const expected={date:'2026-10-12',fromTime:'14:30',throughDate:'2026-10-12'};assert.deepEqual(adjustmentScope(journey,now),expected);assert.deepEqual(validateAdjustmentRequest(raw(),journey,now).scope,expected);});
test('scope, check-in, consent, lifecycle and baseline cannot be forged',()=>{for(const changed of [{healthMetrics:{recovery:12}},{checkIn:{fatigue:4,stress:null,tags:[],healthMetrics:{score:12}}},{consent:false},{expectedVersion:1},{includeWhoop:'yes'},{stance:'expensive'},{checkIn:{fatigue:9,stress:null,tags:[]}},{scope:{...raw().scope,date:'2026-10-11'}}])assert.throws(()=>validateAdjustmentRequest({...raw(),...changed},journey,now));assert.throws(()=>validateAdjustmentRequest(raw(),{...journey,status:'completed'},now));});
const proposal={id:'p1',title:'缩短停留',reason:'少走一点',angle:'pace',tier:'instant',signals:['self_fatigue'],effect:{basis:'estimate'},templates:[{type:'shorten',activityId:'activity-walk',durationMin:45}]};
const candidate={kind:'adjustment',scope:raw().scope,proposals:[proposal]};
test('partial application retains unselected activities, fixed reservations and generation provenance',()=>{const saved=applyAdjustments(journey.plan,candidate,['p1'],journey.draft.trip,'14:30');assert.equal(saved.plan.itinerary[1].durationMin,45);assert.deepEqual(saved.plan.itinerary[2],journey.plan.plan.itinerary[2]);assert.equal(saved.retrievedAt,journey.plan.retrievedAt);assert.equal(journey.plan.plan.itinerary[1].durationMin,90);assert.equal(saved.manualAdjustment.operationCount,1);});
test('unknown, repeated, empty and elapsed selections are refused',()=>{for(const chosen of [[],['missing'],['p1','p1'],[{}]])assert.throws(()=>applyAdjustments(journey.plan,candidate,chosen,journey.draft.trip));assert.throws(()=>applyAdjustments(journey.plan,candidate,['p1'],journey.draft.trip,'15:01'));});
test('applied adjustments retain only accepted titles and self-rating for the follow-up',()=>{
 const saved=applyAdjustments(journey.plan,{...candidate,fatigueBefore:4,proposals:[proposal,{...proposal,id:'unused',title:'未采用的建议'}]},['p1'],journey.draft.trip,'14:30');
 assert.equal(saved.bodyAdjustment.fatigueBefore,4);
 assert.deepEqual(saved.bodyAdjustment.changes,['缩短停留']);
 assert.ok(Number.isFinite(Date.parse(saved.bodyAdjustment.updatedAt)));
 assert.equal(journey.plan.bodyAdjustment,undefined);
});

test("expired route estimates never get committed or block an unrelated selection",()=>{
 const candidate={scope:raw().scope,proposals:[
 {id:"taxi",title:"打车",templates:[{type:"swap_move",activityId:"activity-walk",fromActivityId:"activity-before",mode:"taxi",basis:"amap",minutes:5,checkedAt:new Date(now.getTime()-31*60*1000).toISOString()}]},
 {id:"stop",title:"缩短游览",templates:[{type:"shorten",activityId:"activity-walk",durationMin:60}]}]};
 const apply=(ids)=>applyAdjustments(journey.plan,candidate,ids,journey.draft.trip,"14:30",now.getTime());
 assert.throws(()=>apply(["taxi"]),/路线已超过/);
 assert.equal(apply(["stop"]).plan.itinerary[1].durationMin,60);
});
