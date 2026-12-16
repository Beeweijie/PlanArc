export const roles=["Unassigned","Adviser","Client","Other"];

export const jamieExample=[
  [0,"Before we look at retirement, have any of your account balances changed?"],
  [1,"My savings account balance is now $20,000."],
  [0,"Thanks, Jamie. When do you see yourself finishing work?"],
  [1,"I want to retire at 65. I’d like to keep our normal living expenses the same."],
  [2,"We’d like to spend more time visiting family while we’re both able to travel."],
  [0,"What would you like to allow on top of your usual budget?"],
  [1,"I’d like an extra $10,000 per year for travel for the first five years of retirement."],
  [0,"Would you like to see a second option for comparison?"],
  [1,"Please also model an extra $6,000 per year for travel for the first five years of retirement."],
  [2,"After those trips we expect to go back to our regular budget."],
  [0,"I’ll compare the two options and check when each one starts drawing on savings."],
  [1,"I’ll send my latest savings statement after this meeting."],
];

export function importTurns(text) {
  const clean=text.replace(/^\uFEFF/,"").replaceAll("\r","").trim();
  const time=value=>value.replace(",",".").split(":").reduce((total,s)=>total*60+Number(s),0);
  function line(value){
    const match=value.match(/^([^:]{1,80}):\s*(.+)$/);
    const speaker=match?.[1].trim()||"?";
    return {speaker,text:match?.[2]||value,role:roles.find(r=>r.toLowerCase()===speaker.toLowerCase())||"Unassigned"};
  }
  const turns=[];
  if(clean.includes("-->")){
    for(const group of clean.split(/\n\s*\n/)){
      const rows=group.split("\n"),index=rows.findIndex(s=>s.includes("-->"));
      if(index<0)continue;
      const m=rows[index].match(/^([\d:.,]+)\s*-->\s*([\d:.,]+)/);
      const words=rows.slice(index+1).join(" ").replace(/^<v ([^>]+)>/,"$1: ").replace(/<[^>]*>/g,"").trim();
      if(!m || !words || !Number.isFinite(time(m[1])+time(m[2])) || time(m[2])<time(m[1]))throw Error("Check the subtitle times and text.");
      turns.push({...line(words),start:time(m[1]),end:time(m[2])});
    }
  }else{
    for(const s of clean.split("\n"))if(s.trim())turns.push(line(s.trim()));
  }
  if(!turns.length || turns.length>4000 || turns.some(t=>t.text.length>8000) || clean.length>250000)
    throw Error("Import 1–4,000 turns, up to 8,000 characters per turn and 250,000 characters in total.");
  return turns;
}
