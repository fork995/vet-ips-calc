const {test} = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const html = fs.readFileSync(require.resolve('../index.html'), 'utf8');
const script = html.match(/<script id="potassium-formulas">([\s\S]*?)<\/script>/)[1];
const K = vm.runInNewContext(script+'\nPotassium');
const base = {m:6.65,k:3.25,percent:4,extra:0,parallel:0,maxFlow:Infinity,upper:5.5,limit:60,osmLimit:600,protocol:"aaha",
  target:.1,volume:20,q:12,method:'rate',rates:[1,2,5,11,12,13],step:.01};
function near(value,wanted,tolerance) {assert.ok(Math.abs(value-wanted)<=tolerance, value+' vs '+wanted);}
test('1. Приготовление и пересчёт после набора',()=>{
  const {r}=K.plan(base);
  for(const [key,target,tol] of [['vk',2.07,.001],['vn',17.93,.001],['concentration',55.5,.1],
    ['dose',.1002,.0001],['time',100/60,1e-9],['amount',1.11,.001],['fluid',1.80,.01]]) near(r[key],target,tol);
  assert.equal(K.audit(r,base).errors.length,0);
});
test('2. Проверка назначения с двумя отклонениями',()=>{
  const r=K.mixture(15,15,5,6.65,K.stock(4)), a=K.audit(r,base);
  near(r.v,30,0);near(r.time,6,0);near(r.amount,8.05,.01);near(r.concentration,268.3,.1);
  near(r.dose,.202,.001);near(r.fluid,.75,.01);
  assert.match(a.errors.join(),/лимите 60/);assert.match(a.warnings.join(),/выше диапазона/);
});
test('3. Концентрация при фиксированном разведении не зависит от скорости',()=>{
  for(const target of [.1,.05]){
    const {r,theory}=K.plan({...base,method:'ratio',ratio:1,target});
    near(theory,2.48*target/.1,.01);near(r.concentration,268.3,.1);
    assert.ok(K.audit(r,base).errors.length);
  }
});
test('4. Подбор учитывает доступный ряд скоростей и параллельную жидкость',()=>{
  near(K.minimumRate(6.65,.1,60),11.08,.01);
  const auto={...base,method:'ratio',ratio:'auto'};
  for(const p of [{maxFlow:5},{parallel:2,maxFlow:13},{limit:null}])assert.throws(()=>K.plan({...auto,...p}));
  assert.equal(K.plan(auto).r.q,12);
});
test('5. Суммарная дозировка',()=>{
  const a=K.audit({hourly:4,q:1,concentration:30},{...base,m:10,extra:1.5});
  near(a.total,.55,1e-12);assert.match(a.errors.join(),/0,50/);
});
for(const [k,lo,count] of [[1.99,.5,1],[2,.3,1],[2.5,.3,1],[2.55,.3,2],[2.6,.2,1],[3,.2,1],[3.05,.2,2],[3.1,.1,1],[3.5,.1,1],[3.501,.05,1]])
  test('Диапазон '+k,()=>{const b=K.guideline(k);assert.equal(b.length,count);assert.equal(b[0][1],lo);});
for(const [percent,c] of [[4,.53655],[7.5,1.00604],[10,1.34138]])
  test('Концентрация '+percent+'% и все объёмы/разведения',()=>{
    near(K.stock(percent),c,.00001);
    for(const volume of [10,20,30,50,100,250,500]) for(const ratio of [1,4,9,2.5]){
      const {r,theory}=K.plan({...base,method:'ratio',volume,percent,ratio});
      near(r.v,volume,1e-10);near(r.vk,volume/(1+ratio),.00501);assert.ok(r.q<=theory+1e-12);
      near(r.dose,r.vk*K.stock(percent)*r.q/(volume*base.m),1e-12);
    }
  });
test('Десятичные числа, пустые и некорректные значения',()=>{
  assert.equal(K.number('6,65'),6.65);assert.equal(K.number('0', '',true),0);
  for(const raw of ['',0,-1,'12abc','Infinity','1,2.3'])assert.throws(()=>K.number(raw));
});
test('Невозможная сборка, деление на ноль',()=>{
  for(const args of [[1,-1,2,3,1],[1,2,0,3,1],[1,2,3,0,1],[0,2,3,3,1]])
    assert.throws(()=>K.mixture(...args));
  assert.throws(()=>K.plan({...base,q:.1}));
});
test('Полные шприцы и остаток, длительность фиксирована',()=>{
  const {r,parts}=K.plan({...base,method:'time',hours:4});
  assert.equal(parts.length,2);assert.equal(parts[0].count,2);assert.equal(parts[1].r.v,8);
  near(parts[1].r.vk,.83,.001);near(r.vk,4.97,.001);assert.equal(r.time,4);
});
test('Референс, предел дозы и лимит доступа',()=>{
  const r={hourly:5,q:1,concentration:61};
  const p={...base,m:10,k:6};
  assert.match(K.audit(r,p).errors.join(),/референса/);
  assert.match(K.audit(r,p).warnings.join(),/предельная/);
  assert.match(K.audit(r,{...base,limit:null}).errors.join(),/ЦВК/);
  assert.equal(K.audit({...r,hourly:1},{...base,limit:70}).errors.length,0);
});
const icu = {...base,protocol:'icu',target:.2};
for(const [k,target] of [[1.99,.5],[2,.4],[2.49,.4],[2.5,.3],[2.99,.3],[3,.2],[3.25,.2],[3.5,.2],[3.51,.1]])
  test('ОРИТ: калий крови '+k,()=>assert.equal(K.guideline(k,'icu')[0][1],target));

test('ОРИТ: проверка 15 + 15 мл при 5 мл/ч',()=>{
  const r=K.mixture(15,15,5,icu.m,K.stock(4));
  const {warnings,errors}=K.audit(r,icu);
  near(r.dose,.202,.001);near(r.concentration,268.3,.1);near(r.osmolarity,691,.5);
  near(r.time,6,0);near(r.amount,8.05,.01);
  assert.match(warnings.join(),/ОРИТ на \+0,001/);
  assert.match(errors.join(),/лимите 60/);assert.match(errors.join(),/600 мОсм/);
});
test('ОРИТ: подбор скорости 1:1',()=>{
  const {r,theory}=K.plan({...icu,method:'ratio',ratio:1});
  near(theory,4.96,.01);near(r.concentration,268.3,.1);near(r.osmolarity,691,.5);
});
for(const [ratio,wanted] of [[1,691],[2,563],[4,461],[8,393],[9,385]])
  test('Расчётная осмолярность 1:'+ratio,()=>near(K.mixture(1,ratio,2,4,K.stock(4)).osmolarity,wanted,.51));
test('Независимые лимиты для обоих протоколов',()=>{
  const r=K.mixture(15,15,5,icu.m,K.stock(4));
  for(const protocol of ['icu','aaha']){
    const audit=(limit,osmLimit)=>K.audit(r,{...icu,protocol,limit,osmLimit}).errors;
    assert.match(audit(300,600).join(),/осмолярность/);assert.equal(audit(300,600).length,1);
    assert.match(audit(60,700).join(),/Концентрация/);assert.equal(audit(60,700).length,1);
    assert.equal(audit(null,null).length,2);assert.equal(audit(300,700).length,0);
    assert.equal(K.audit(r,{...icu,protocol,extra:4,maxFlow:4}).errors.length,4);
  }
});
test('Автоподбор проверяет осмолярность приготовленного раствора после округления',()=>{
  const p={...icu,method:'ratio',ratio:'auto',limit:300,osmLimit:600};
  const result=K.plan({...p,rates:[5,6,7]});
  assert.equal(result.r.q,7);
  assert.throws(()=>K.plan({...p,rates:[5,6]}),/невозможно/);
  assert.throws(()=>K.plan({...p,osmLimit:null}),/лимит осмолярности/);
});
test('Полная точность для трёх концентраций и данные производителя',()=>{
  for(const percent of [4,7.5,10]){
    const c=K.stock(percent);
    near(K.mixture(1,2,1,1,c).osmolarity,(percent*10/74.55*2000+616)/3,1e-12);
  }
  const p={...icu,method:'time',hours:4,stockOsm:1080,salineOsm:310};
  const {r,parts}=K.plan(p);
  for(const mix of [r,...parts.map(s=>s.r)])near(mix.osmolarity,(1080*mix.vk+310*mix.vn)/mix.v,1e-12);
});
