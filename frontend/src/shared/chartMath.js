// Nice monetary intervals. Keep enough precision to distinguish neighbouring ticks.
export function moneyAxis(amounts, {zero = false, steps = 4} = {}) {
  const values = amounts.filter(n => n != null && Number.isFinite(+n)).map(Number);
  const min = Math.min(...values), max = Math.max(...values);
  if (!values.length) return null;
  const pad = zero ? 0 : Math.max((max - min) * .04, Math.abs(max) * .002, .01);
  const a = zero ? Math.min(min, 0) : min >= 0 ? Math.max(0, min-pad) : min-pad;
  const b = zero ? Math.max(max, 0) : max <= 0 && min < 0 ? Math.min(0, max+pad) : max+pad;
  const rough = (b - a || 1) / steps;
  const power = 10 ** Math.floor(Math.log10(rough));
  const step = [1,2,2.5,5,10].find(m => m * power >= rough) * power;
  const lo = Math.floor(a/step), hi = Math.max(lo+1, Math.ceil(b/step));
  const ticks = Array.from({length:hi-lo+1}, (_,i) => (lo+i)*step);
  const [unit,suffix] = [[1e12,"T"],[1e9,"B"],[1e6,"M"],[1e3,"k"],[1,""]]
    .find(([u]) => (Math.max(Math.abs(a),Math.abs(b)) >= u && step >= u / 1000) || u === 1);
  const digits = Math.min(8, Math.max(0, Math.ceil(Math.log10(unit/step)) + 1));
  const format = new Intl.NumberFormat("en-AU",{maximumFractionDigits:digits});
  const label = n => !n ? "$0" : (n<0 ? "−" : "") + "$" + format.format(Math.abs(n)/unit) + suffix;
  return {low:ticks[0], high:ticks.at(-1), ticks, label};
}

export function tickIndices(count, space, minGap) {
  if (count < 2) return [0];
  const increment = [1,2,5,10,20,25,50,100].find(n=>space*n/(count-1)>=minGap) || count;
  const indices=[0];
  for(let year=increment;year<count;year+=increment){
    if((year-1)*space/(count-1) < minGap*.8 || (count-year)*space/(count-1)<minGap*.8) continue;
    indices.push(year-1);
  }
  return [...indices,count-1];
}

export function nearestIndex(values, n) {
  let best = 0;
  for (let j = 1; j < values.length; j++) {
    if (Math.abs(values[j]-n) < Math.abs(values[best]-n)) best = j;
  }
  return best;
}

// Consecutive years share a row only when every displayed annual budget matches.
// Never combine a missing year with a zero budget.
export function budgetPeriods(series,years) {
  const periods=[];
  for(let i=0; i<years; i++){
    const amounts=series.map(rows=>rows[i] ? Math.round(rows[i].budget*100) : null);
    const prev=periods.at(-1);
    if(prev && amounts.every((v,j)=>v===prev.amounts[j])) prev.end=i+1;
    else periods.push({start:i+1,end:i+1,amounts});
  }
  return periods;
}
