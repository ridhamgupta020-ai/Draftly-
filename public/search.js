export function normalizeSearchQuery(value){return String(value??'').replace(/\s+/g,' ').trim().slice(0,120)}
export function preserveRankedHits(hits=[],rows=[]){
  const byId=new Map();for(const row of rows)if(row?.id&&!byId.has(row.id))byId.set(row.id,row);
  const seen=new Set(),ordered=[];
  for(const hit of hits){if(!hit?.id||seen.has(hit.id))continue;seen.add(hit.id);const row=byId.get(hit.id);if(row)ordered.push(row)}
  return ordered;
}
