const {test} = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const html = fs.readFileSync(require.resolve('../index.html'), 'utf8');
const script = html.match(/<script id="potassium-formulas">([\s\S]*?)<\/script>/)[1];
const K = vm.runInNewContext(script+'\nPotassium');
const base={m:6.65,k:3.25,target:.20,hours:6,percent:4,ratio:1,protocol:'icu',
  extra:0,parallel:0,limit:60,osmLimit:600,maxFlow:Infinity,upper:5.5};
function course(p) {
  const need=K.requirement(p.m,p.target,p.hours,p.percent);
  const r=K.prepare(need,p);
  return {need,r,a:K.audit(r,p)};
}
function near(actual,expected,tol=1e-10){assert.ok(Math.abs(actual-expected)<=tol,actual+' vs '+expected);}
for(const [k,lo,count] of [[1.99,.5,1],[2,.3,1],[2.5,.3,1],[2.55,.3,2],[2.6,.2,1],[3,.2,1],[3.05,.2,2],[3.1,.1,1],[3.5,.1,1],[3.501,.05,1]])
  test('Диапазон '+k,()=>{const b=K.guideline(k);assert.equal(b.length,count);assert.equal(b[0][1],lo);});
test('Десятичные числа, пустые и некорректные значения',()=>{
  assert.equal(K.number('6,65'),6.65);assert.equal(K.number('0', '',true),0);
  for(const raw of ['',0,-1,'12abc','Infinity','1,2.3'])assert.throws(()=>K.number(raw));
});
for(const [k,target] of [[1.99,.5],[2,.4],[2.49,.4],[2.5,.3],[2.99,.3],[3,.2],[3.25,.2],[3.5,.2],[3.51,.1]])
  test('ОРИТ: калий крови '+k,()=>assert.equal(K.guideline(k,'icu')[0][1],target));

for(const [ratio,vn,q] of [[1,14.87,4.96],[2,29.75,7.44],[3,44.62,9.92],[4,59.49,12.39]])
  test('Контрольный пример, 1:'+ratio,()=>{
    const {need,r,a}=course({...base,ratio});
    near(need.amount,7.98);near(need.volume,14.872725);
    assert.equal(r.vk,14.87);assert.equal(r.vn,vn);assert.equal(r.q,q);
    near(r.time,(14.87+vn)/q);near(r.dose,14.87*K.stock(4)*q/((14.87+vn)*6.65));
    assert.equal(a.warnings.length,0);
    assert.ok(a.exceeded.has('concentration'));
    assert.equal(a.exceeded.has('osmolarity'),ratio===1);
  });
for(const protocol of ['icu','aaha'])for(const percent of [4,7.5,10])for(const ratio of [1,2,3,4])
  test(protocol+' KCl '+percent+'% 1:'+ratio+' — все дозы и периоды',()=>{
    for(const hours of [2,4,6,8,12,24]) for(let i=1;i<=50;i++){
      const p={...base,protocol,percent,ratio,hours,target:i/100};
      const {need,r,a}=course(p);
      near(need.amount,6.65*p.target*hours);
      near(r.vk,need.volume,.005000001);near(r.vn,need.volume*ratio,.005000001);
      near(r.osmolarity,(percent*10/74.55*2000*r.vk+308*r.vn)/r.v);
      near(r.concentration,r.vk*need.c*1000/r.v);near(r.fluid,r.q/6.65);
      assert.ok(a.total<=.5,'округление превышает предел');
    }
  });
test('Пограничные результаты проверяются до форматирования',()=>{
  const {r}=course(base);
  const delta=1e-9;
  const p={...base,limit:r.concentration-delta,osmLimit:r.osmolarity-delta,
    maxFlow:r.q-delta,extra:base.m*(.5+delta)-r.hourly};
  const a=K.audit(r,p);
  assert.equal(a.exceeded.size,4);
  const equal=K.audit(r,{...base,limit:r.concentration,osmLimit:r.osmolarity,maxFlow:r.q});
  assert.equal(equal.exceeded.size,0);
});
test('Округление скорости вниз у лимита жидкости',()=>{
  const {r}=course({...base,maxFlow:4.959});
  assert.equal(r.q,4.95);near(r.time,r.v/4.95);
});
test('Превышение с параллельными источниками остаётся видимым',()=>{
  const {r,a}=course({...base,extra:3,parallel:3,maxFlow:7});
  assert.equal(r.q,4.96);
  assert.ok(a.exceeded.has('dose'));assert.ok(a.exceeded.has('flow'));
});
test('ЦВК: два независимых явных предела',()=>{
  assert.equal(course({...base,limit:null,osmLimit:null}).a.errors.length,2);
  assert.equal(course({...base,limit:300,osmLimit:null}).a.errors.length,1);
  assert.equal(course({...base,limit:300,osmLimit:700}).a.errors.length,0);
});
test('Референс, поддержка, существенное отклонение и данные производителя',()=>{
  assert.match(course({...base,k:6,maintenance:true}).a.errors.join(),/референса/);
  assert.match(course({...base,k:4,maintenance:false}).a.errors.join(),/поддерживающего/);
  assert.match(course({...base,target:.3}).a.warnings.join(),/вне ориентира/);
  near(course({...base,stockOsm:1600,salineOsm:310}).r.osmolarity,955);
});
test('Невозможный набор, недопустимые исходные данные',()=>{
  assert.throws(()=>course({...base,m:.001}),/невозможно/);
  for(const p of [{hours:0},{m:-1},{target:NaN},{percent:0},{m:1e308},{ratio:5}])
    assert.throws(()=>course({...base,...p}));
});
