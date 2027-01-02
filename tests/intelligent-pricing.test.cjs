const test=require("node:test"),assert=require("node:assert/strict"),fs=require("node:fs"),path=require("node:path"),ts=require("typescript");
const src=fs.readFileSync(path.join(__dirname,"../lib/pricing/engine.ts"),"utf8");
const mod={exports:{}};
new Function("module","exports","require",ts.transpileModule(src,{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText)(mod,mod.exports,require);
const {financialPrice,servicePrice,productiveCapacity,materialCost,weightedPaymentRate,commercialPrice,planPrice,packagePrice,planCapacity,deductionRate}=mod.exports;
const rules=(c="30",i="6",f="2")=>[{name:"Impostos",rate:i,basis:"GROSS"},{name:"Taxas",rate:f,basis:"GROSS"},{name:"Comissão",rate:c,basis:"GROSS"}];
const base={baseCost:"23",variableCost:"3",price:"50",deductions:rules(),minMargin:"10",targetMargin:"20",minutes:"40",volume:"200",rounding:"REAL"};
const near=(actual,expected,epsilon=.01)=>assert.ok(Math.abs(Number(actual)-expected)<epsilon,`${actual} != ${expected}`);
test("reference service: correct price thresholds, margins, annual impact and contribution",()=>{
 const r=financialPrice(base);
 assert.equal(r.equilibrium,"37.10");assert.equal(r.commercialMinimum,"44.24");assert.equal(r.ideal,"54.77");assert.equal(r.suggested,"55.00");assert.equal(r.profit,"8.00");near(r.margin,16);
 assert.equal(r.recommendedProfit,"11.10");near(r.recommendedMargin,20.1818);assert.equal(r.currentMonthly,"1600.00");assert.equal(r.projectedMonthly,"2220.00");assert.equal(r.monthlyImpact,"620.00");assert.equal(r.annualImpact,"7440.00");assert.equal(r.contribution,"28.00");assert.equal(r.profitPerHour,"12.00");
 const r55=financialPrice({...base,price:"55"});near(r55.margin,20.1818);assert.equal(r55.status,"RENTAVEL");
 const r30=financialPrice({...base,price:"30"});assert.equal(r30.profit,"-4.40");assert.equal(r30.status,"PREJUIZO");assert.equal(r30.maxDiscount,"0.0000");
});
test("infeasible target is null but the current profit is still computed",()=>{
 const r=financialPrice({...base,targetMargin:"62"});assert.equal(r.ideal,null);assert.equal(r.suggested,null);assert.equal(r.profit,"8.00");
 assert.throws(()=>financialPrice({...base,minutes:"0"}));assert.throws(()=>financialPrice({...base,price:"0"}));assert.throws(()=>financialPrice({...base,targetMargin:"5"}));
});
test("different professional capacity, chair limit, occupancy and validation",()=>{
 const c=productiveCapacity({fixedCost:"9000",occupancy:"50",professionals:["a","b","c"].map(id=>({id,netMinutes:"12000"}))});
 assert.equal(c.productiveMinutes,"18000");assert.equal(c.perMinute,"0.5");assert.equal(c.perHour,"30.00");
 const restricted=productiveCapacity({fixedCost:"9000",occupancy:"50",professionals:[{id:"a",netMinutes:"12000"},{id:"b",netMinutes:"10000"}],chairMinutes:"20000"});assert.equal(restricted.productiveMinutes,"10000");
 assert.throws(()=>productiveCapacity({fixedCost:"1",occupancy:"0",professionals:[{id:"a",netMinutes:"10"}]}));
 assert.throws(()=>productiveCapacity({fixedCost:"1",occupancy:"50",professionals:[{id:"a",netMinutes:"10"},{id:"a",netMinutes:"10"}]}));
});
test("stock conversions and unknown costs are not free",()=>{
 const x={price:"60",packQuantity:"1",packUnit:"l",usedQuantity:"10",usedUnit:"ml",waste:"0"};
 assert.equal(materialCost(x).cost,"0.6");assert.equal(materialCost({...x,waste:"10"}).cost,"0.66");
 assert.throws(()=>materialCost({...x,price:null}));assert.throws(()=>materialCost({...x,price:"0"}));assert.throws(()=>materialCost({...x,packQuantity:"0"}));assert.throws(()=>materialCost({...x,usedUnit:"kg"}));
 assert.equal(materialCost({price:"12",packQuantity:"1",packUnit:"dz",usedQuantity:"2",usedUnit:"un",waste:"0"}).cost,"2");
});
test("service costs include fixed commission, fee, materials and labor",()=>{
 let r=servicePrice({...base,operationPerMinute:".5".replace(/^\./,"0."),execution:"35",preparation:"2",cleaning:"3",materialCosts:["3"],laborCost:"0",fixedCommission:"0",fixedFee:"0",otherVariableCost:"0"});
 assert.equal(r.baseCost,"23");assert.equal(r.ideal,"54.77");
 r=servicePrice({...base,operationPerMinute:"0.5",execution:"40",preparation:"0",cleaning:"0",materialCosts:["3"],laborCost:"2",fixedCommission:"4",fixedFee:"1",otherVariableCost:"0"});
 assert.equal(r.baseCost,"30");assert.equal(r.variableCost,"8");
});
test("weighted payment mix and net-based commission",()=>{
 assert.equal(weightedPaymentRate([{share:"40",fee:"3.5"},{share:"30",fee:"1.5"},{share:"30",fee:"0.5"}]),"2");
 assert.throws(()=>weightedPaymentRate([{share:"90",fee:"2"}]));
 assert.equal(deductionRate([{name:"tax",rate:"10",basis:"GROSS"},{name:"commission",rate:"30",basis:"AFTER_PREVIOUS"}]).toFixed(),"0.37");
 assert.throws(()=>deductionRate([{name:"tax",rate:"10",basis:"GROSS"},{name:"tax",rate:"20",basis:"GROSS"}]));
});
const plan={price:"199.90",deductions:rules("15","6","3"),minMargin:"10",targetMargin:"20",volume:"100",rounding:"CENT",additional:"5",reserve:"0",unlimited:false,policy:"BALANCED",items:[
 {cost:"23",variableCost:"3",commissionPerUse:"0",minutes:"40",retail:"50",average:"3",maximum:"4",stress:null},
 {cost:"15",variableCost:"2",commissionPerUse:"0",minutes:"30",retail:"35",average:"2",maximum:"4",stress:null},
 {cost:"5",variableCost:"1",commissionPerUse:"0",minutes:"10",retail:"15",average:"1",maximum:"2",stress:null}]};
test("reference limited plan: expected, integral and balanced policy",()=>{
 const r=planPrice(plan);assert.equal(r.expected.baseCost,"109");assert.equal(r.integral.baseCost,"167");assert.equal(r.expected.ideal,"194.65");assert.equal(r.integral.ideal,"298.22");
 assert.equal(r.expected.equilibrium,"143.43");assert.equal(r.integral.equilibrium,"219.74");assert.equal(r.expected.commercialMinimum,"165.16");assert.equal(r.integral.commercialMinimum,"253.04");near(r.expected.margin,21.47);near(r.integral.margin,-7.54);assert.equal(r.status,"ALTO_RISCO");assert.equal(r.recommended,"219.74");
 assert.equal(planPrice({...plan,policy:"CONSERVATIVE"}).recommended,"298.22");assert.equal(planPrice({...plan,policy:"BALANCED_MIN"}).recommended,"253.04");
 assert.throws(()=>planPrice({...plan,items:[{...plan.items[0],average:"5"}]}));
});
test("unlimited stress scenario and economic thresholds are not contract limits",()=>{
 const p={...plan,price:"149.90",unlimited:true,items:[{...plan.items[0],average:"3",maximum:null,conservative:"4",stress:"8"}]};
 const r=planPrice(p);assert.equal(r.sustainableUses,"4");assert.equal(r.targetUses,"3");assert.equal(r.scenario,"ESTRESSE");assert.equal(r.integral.profit,"-75.08");assert.equal(r.status,"ALTO_RISCO");
 assert.throws(()=>planPrice({...p,items:[{...p.items[0],stress:null}]}));
});
test("package requires complete utilization, discount based on retail, and reserved capacity is shared",()=>{
 const r=packagePrice({...plan,price:"90",items:[{...plan.items[0],average:"2",maximum:"2"}]});
 assert.equal(r.baseCost,"51");assert.equal(r.retail,"100.00");assert.equal(r.offeredDiscount,"10.0000");
 assert.throws(()=>packagePrice({...plan,items:[plan.items[0]]}));
 const c=planCapacity("18000","50",[{members:"50",minutesEach:"100"},{members:"20",minutesEach:"100"}],"100");
 assert.equal(c.remaining,"2000");assert.equal(c.available,"20");
 assert.equal(planCapacity("18000","50",[{members:"100",minutesEach:"100"}],"100").overCapacity,true);
});
test("commercial rounding never goes below floor",()=>{
 for(const policy of ["CENT","REAL","90","99","5","10"])assert.ok(Number(commercialPrice("54.77",policy))>=54.77);
 assert.equal(commercialPrice("54.95","90"),"55.90");assert.equal(commercialPrice("54.77","5"),"55.00");
 assert.equal(financialPrice({...base,price:"40"}).maxDiscount,"0.0000");
});
test("schedule import clamps branch opening, excludes vacation and unions overlapping breaks and closures",()=>{
 const src=fs.readFileSync(path.join(__dirname,"../lib/pricing/schedule.ts"),"utf8"),mod={exports:{}};
 new Function("module","exports",ts.transpileModule(src,{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText)(mod,mod.exports);
 const profile={workHours:[{day:1,start:"08:00",end:"18:00"}],breaks:[{day:1,start:"12:00",end:"13:00"}],leaves:[{from:"2027-01-11",to:"2027-01-11"}]};
 const args={period:"2027-01",professionalId:"a",unitId:"u",assignedUnit:"u",profile,timezone:"America/Sao_Paulo",unitHours:{openMinute:540,closeMinute:1020},blocks:[{barberId:"*",unitId:"u",startsAt:"2027-01-04T12:30:00-03:00",endsAt:"2027-01-04T13:30:00-03:00",status:"CLOSED"}]};
 assert.equal(mod.exports.estimateScheduledMinutes(args),1230);
 assert.equal(mod.exports.estimateScheduledMinutes({...args,assignedUnit:null}),null);
});
