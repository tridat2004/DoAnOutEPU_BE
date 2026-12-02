const {test}=require('node:test'),assert=require('node:assert/strict');
const {forecast}=require('../src/modules/capacity/capacity.math');
const today='2026-12-07'; // Monday
const task=(hours,start=today,end='2026-12-11')=>({startDate:start,dueDate:end,remainingHours:hours,estimatedHours:null});
test('overlap allocates weekday hours and flags daily peaks, not just date overlap',()=>{
 const a=forecast(40,[task(20)],today,'2026-12-11',task(15),today);
 assert.equal(a.allocatedHours,20);assert.equal(a.availableHours,20);assert.equal(a.overbookedDays,0);
 const b=forecast(40,[task(35)],today,'2026-12-11',task(20),today);
 assert.equal(b.overbookedDays,5);assert.equal(b.overloadHours,15);
 const c=forecast(40,[task(9,today,today)],today,'2026-12-11',undefined,today);
 assert.equal(c.overbookedDays,1);assert.equal(c.overloadHours,1);
});
test('unknown effort is not free, completed effort is zero, past work carries forward',()=>{
 assert.equal(forecast(40,[task(null)],today,'2026-12-11',undefined,today).status,'partial');
 assert.equal(forecast(40,[task(0)],today,'2026-12-11',undefined,today).allocatedHours,0);
 assert.equal(forecast(40,[task(10,'2026-12-01','2026-12-04')],today,'2026-12-11',undefined,today).overloadHours,2);
 assert.equal(forecast(40,[task(40,'2026-12-14','2026-12-18')],today,'2026-12-11',undefined,today).allocatedHours,0);
 assert.equal(forecast(0,[],today,'2026-12-11',task(5),today).overloadHours,5);
});
test('missing target dates and weekends explicitly report unknown',()=>{
 assert.equal(forecast(40,[],null,null,task(4),today).status,'unknown');
 assert.equal(forecast(40,[],'2026-12-12','2026-12-13',task(4,'2026-12-12','2026-12-13'),today).status,'unknown');
});
