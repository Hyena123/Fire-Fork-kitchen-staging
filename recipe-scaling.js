/* Fire & Whisk Kitchen: derived per-cook recipe view. Authoritative snapshots are never modified. */
(function(root){
'use strict';
// These fingerprints select culinary display rules only. Keep cookbook links out of public code.
const cookbookProfiles = Object.freeze({
  '272c4c26d19e8060': 'tilapia',
  '321a0e6395f7db19': 'shrimp',
  '1841badb032affee': 'chicken',
  '1a09f6cc11578338': 'chili',
  'a6778edb9d8b941a': 'potatoes',
  '73ba1cd9b427ca40': 'turkey'
});
function profileKey(docId) {
  let hash = 0xcbf29ce484222325n;
  for (const char of docId) {
    hash = BigInt.asUintN(64, (hash ^ BigInt(char.charCodeAt(0))) * 0x100000001b3n);
  }
  return hash.toString(16).padStart(16, '0');
}
function createEngine(profiles = cookbookProfiles) {
function profileFor(recipe) {
  const docId = typeof recipe?.docId === 'string' && /^[\w-]{1,256}$/.test(recipe.docId) ? recipe.docId : null;
  const id = docId || /^g-([\w-]+)$/.exec(recipe?.id || '')?.[1]
    || /^https:\/\/docs\.google\.com\/document\/d\/([\w-]+)(?:\/|$)/.exec(recipe?.url || '')?.[1];
  return id && profiles[profileKey(id)];
}
const fractions={'¼':.25,'½':.5,'¾':.75,'⅛':.125,'⅜':.375,'⅝':.625,'⅞':.875,'⅓':1/3,'⅔':2/3};
const quantity=String.raw`(?:\d+(?:\s+\d+)?\/\d+|\d+(?:\.\d+)?(?:\s*[¼½¾⅛⅜⅝⅞⅓⅔])?|[¼½¾⅛⅜⅝⅞⅓⅔])`;
const units=String.raw`(?:Tbls|tbsp|tablespoons?|tsp|teaspoons?|cups?|ounces?|oz|lbs?|pounds?|grams?|g|ml|liters?|quarts?|pints?|cloves?|cans?)`;
const measureRx=new RegExp('('+quantity+')(?:\\s*[-–—]\\s*('+quantity+'))?\\s*('+units+')\\b','gi');
const meatRx=/\b(?:meat|turkeys?|chickens?|wings?|drums?|brisket|pork|beef|steaks?|burgers?|patties|ribs?|shrimp|fish|salmon|tilapia|lamb)\b/i;
const saltRx=/\bsalt\b/i;
const unsafeRx=/\b(?:cure|curing|nitrite|nitrate|pink salt|prague powder)\b/i;
const wetRx=/\b(?:wet[\s-]*brine|brine liquid|soaking brine|brine solution)\b/i;
function number(s){
 const t=String(s).trim().replace(/(\d)\s+([¼½¾⅛⅜⅝⅞⅓⅔])/g,'$1$2');
 const m=/^(\d+(?:\.\d+)?)?([¼½¾⅛⅜⅝⅞⅓⅔])?$/.exec(t);
 if(m)return Number(m[1]||0)+(fractions[m[2]]||0)||null;
 const f=/^(?:(\d+)\s+)?(\d+)\/(\d+)$/.exec(t);
 if(f&&Number(f[3])>0)return Number(f[1]||0)+Number(f[2])/Number(f[3]);
 return null;
}
function fmt(n){return String(Number(n.toFixed(2)))}
function range(min,max){return fmt(min)+(max-min>.009?'–'+fmt(max):'')}
// Round only displayed scaled spoon measures, never the scale factor, source
// snapshot, cooking duration, temperature or other measurement units.
function eighthsText(eighths){
 const whole=Math.floor(eighths/8),fraction=['','⅛','¼','⅜','½','⅝','¾','⅞'][eighths%8];
 return (whole?String(whole):'')+fraction;
}
function spoonMeasure(low,high,unit){
 const multiplier=unit==='Tbls'?24:8;
 const lo=Math.round(low*multiplier),hi=Math.round(high*multiplier);
 const tsp=n=>n===0?'less than ⅛ tsp':eighthsText(n)+' tsp';
 if(lo===0)return hi===0?tsp(lo):tsp(lo)+' to '+tsp(hi);
 // Whole tablespoons are standard spoons; use teaspoons for fractions of one.
 if(unit==='Tbls'&&lo>=24&&lo%24===0&&hi%24===0){
  return String(lo/24)+(hi!==lo?'–'+String(hi/24):'')+' Tbls';
 }
 // A single large amount can be measured using whole tablespoons and teaspoons.
 if(unit==='Tbls'&&lo===hi&&lo>=24){
  const whole=Math.floor(lo/24),rem=lo%24;
  return whole+' Tbls'+(rem?' + '+tsp(rem):'');
 }
 // Use one common unit for a range; do not round each component separately.
 return eighthsText(lo)+(hi!==lo?'–'+eighthsText(hi):'')+' tsp';
}
function displayMeasure(low,high,unit){
 if(unit==='tsp'||unit==='Tbls')return spoonMeasure(low,high,unit);
 return range(low,high)+' '+(unit==='cup'?'cup'+(high>1.005?'s':''):unit);
}
function normalizeUnit(u){
 const t=u.toLowerCase();
 if(/^(tbls|tbsp|tablespoon)/.test(t))return 'Tbls';
 if(/^(tsp|teaspoon)/.test(t))return 'tsp';
 if(/^cups?/.test(t))return 'cup';
 if(/^(lbs?|pounds?)/.test(t))return 'lb';
 if(/^(oz|ounce)/.test(t))return 'oz';
 if(/^(grams?|g)$/.test(t))return 'g';
 return t.replace(/s$/,'');
}
function parseMeasurements(text){
 const out=[];
 for(const m of String(text).matchAll(measureRx)){
  const lo=number(m[1]),hi=m[2]?number(m[2]):lo;
  if(lo!==null&&hi!==null&&lo>0&&hi>=lo)
   out.push({start:m.index,end:m.index+m[0].length,low:lo,high:hi,unit:normalizeUnit(m[3]),original:m[0],suffix:String(text).slice(m.index+m[0].length).trim()});
 }
 return out;
}
function richReplace(source,edits){
 const original=String(source.text??source),runs=Array.isArray(source.runs)&&source.runs.length?source.runs:[{text:original,bold:false}];
 const all=runs.map(r=>String(r.text||'')).join('');
 const base=all===original?all:original;
 const segments=[];let at=0;
 for(const r of (all===original?runs:[{text:original,bold:false}])){
  const end=at+String(r.text||'').length;segments.push({start:at,end,bold:!!r.bold});at=end;
 }
 const parts=[];const emit=(text,bold)=>{if(!text)return;if(parts.length&&parts.at(-1).bold===bold)parts.at(-1).text+=text;else parts.push({text,bold})};
 function copy(a,b){for(const r of segments){const from=Math.max(a,r.start),to=Math.min(b,r.end);if(to>from)emit(base.slice(from,to),r.bold)}}
 let pos=0;
 for(const e of edits.sort((a,b)=>a.start-b.start)){
  if(e.start<pos||e.end>original.length)continue;
  copy(pos,e.start);
  const bold=segments.find(r=>r.start<=e.start&&r.end>e.start)?.bold||false;
  emit(e.value,bold);pos=e.end;
 }
 copy(pos,original.length);
 return {text:parts.map(p=>p.text).join(''),runs:parts};
}
function guide(recipe,actual,ref){
 const n=(recipe?.ingredients || []).filter(text=>! /\b(?:stock|broth|extract|sauce|powder)\b/i.test(text)).join(' ').toLowerCase();
 let kind='unknown',message='Cooking time cannot be reliably recalculated from weight alone. Follow the original method and temperature checks.';
 if(profileFor(recipe)==='chili') return {kind:'batch',message:'Keep the original reheating and simmer instructions. Check the doneness and temperature in the recipe.',originalTime:true,actualLb:actual,referenceLb:[ref.min,ref.max]};
 if(/\b(brisket|whole turkey|pork shoulder|pork butt|pulled pork)\b/.test(n)){
  kind='variable';message='Larger or thicker cuts may need a longer cook, but time does not increase proportionally with weight. The original time is a reference only; use the specified internal-temperature and tenderness checks, and allow a scheduling buffer.';
 }else if(/\b(ground beef|hamburgers?|burgers?|patty|patties|steaks?|chops?|wings?|drums?|shrimp)\b/.test(n)){
  kind='batch';message='With the same thickness and equipment temperature, cook each batch for the original time range. More meat may require additional batches, not longer time per piece. Check doneness for each batch.';
 }
 return {kind,message,originalTime:true,actualLb:actual,referenceLb:[ref.min,ref.max]};
}

function rateEdits(text,actual){
 if(!/\bper\s*(?:lb|pound)\b/i.test(text)||!saltRx.test(text)||unsafeRx.test(text)||wetRx.test(text))return [];
 const measurements=parseMeasurements(text).filter(x=>['tsp','Tbls'].includes(x.unit));
 if(!measurements.length)return [];
 const edits=measurements.map(m=>({start:m.start,end:m.end,value:displayMeasure(m.low*actual,m.high*actual,m.unit)}));
 const intro=/\bper\s*(?:lb|pound)\s*[:,]?\s*(?:use\s*)?/i.exec(text);
 if(intro)edits.push({start:intro.index,end:intro.index+intro[0].length,value:'For '+fmt(actual)+' lb, use '});
 return edits;
}
// A stock line can contain a total, starting amount and reserve. Match each
// step measurement to its ingredient and exact source quantity before editing.
function chiliIngredientFor(unit, before, after) {
 if(unit==='cup' && /^\s+(?:reserved\s+)?stock\b/i.test(after)) return /\bbeef stock\b/i;
 if(unit==='cup' && /^\s+crushed tomatoes\b/i.test(after)) return /\bcrushed tomatoes\b/i;
 if(unit==='Tbls' && /^\s+tomato paste\b/i.test(after)) return /\btomato paste\b/i;
 if(unit==='g' && (/\b(?:crushed\s+)?tomatoes\s*\(\s*(?:about\s*)?$/i.test(before) || /^\s+(?:crushed\s+)?tomatoes\b/i.test(after))) return /\btomatoes\b/i;
 return null;
}
function scale(recipe,ref,actual){
 if(!recipe||!ref||!Number.isFinite(Number(actual))||Number(actual)<.1||Number(actual)>200||!(ref.min>0&&ref.max>=ref.min))return {error:'Recipe meat weight or chosen weight is invalid.'};
 const result={...recipe,ingredients:[],steps:[],ingredientBlocks:[],originalRecipe:recipe,scaleWarnings:[],scaleInfo:guide(recipe,Number(actual),ref)};
 const ingredientEntries=Array.isArray(recipe.ingredientBlocks)&&recipe.ingredientBlocks.some(x=>x?.kind==='ingredient')?recipe.ingredientBlocks:(recipe.ingredients||[]).map(text=>({kind:'ingredient',text}));
 const measureMappings=[];let wet=false;
 const isChili=profileFor(recipe)==='chili';
 for(const entry of ingredientEntries){
  if(entry.kind==='heading'){wet=wetRx.test(entry.text||'');result.ingredientBlocks.push({...entry});continue}
  if(entry.kind!=='ingredient')continue;
  const text=String(entry.text||'');const measures=parseMeasurements(text),isWet=wet||wetRx.test(text);
  const edits=[];
  if(!isWet&&!unsafeRx.test(text)&&/^\s*per\s*(?:lb|pound)\s*:/i.test(text)&&saltRx.test(text)){
   edits.push(...rateEdits(text,Number(actual)));
   if(!edits.length)result.scaleWarnings.push('Per-pound salt could not be calculated safely: '+text);
  }else if(!isWet&&!unsafeRx.test(text)&&!/^\s*per\s*(?:lb|pound)\s*:/i.test(text)){
   for(const m of measures){
    // Package sizes (e.g. 15 oz cans) are fixed retail units, not a scalable dose.
    // Leave the pack size intact and warn about the number of packages.
    if(m.unit==='oz'&&/\b(?:cans?|tins?|packages?|packets?|jars?)\b/i.test(text.slice(m.end,m.end+38))){
      result.scaleWarnings.push('Package count must be checked separately; original package size is unchanged: '+text);
      continue;
    }
    const individualMeatWeight=meatRx.test(text)&&m.unit==='lb'&&/\beach\b/i.test(text);
    if(individualMeatWeight){result.scaleWarnings.push('Individual meat weights and piece counts require review for '+fmt(actual)+' lb total: '+text);continue}
    const isMeat=meatRx.test(text)&&m.unit==='lb'&&Math.abs(m.low-ref.min)<.001&&Math.abs(m.high-ref.max)<.001;
    const isSalt=saltRx.test(text);
    if(isMeat&&ref.min===ref.max){
      edits.push({start:m.start,end:m.end,value:fmt(actual)+' lb'});
      measureMappings.push({...m,scaled:fmt(actual)+' lb',source:text});
      continue;
    }
    if(isMeat&&m.unit==='lb'&&ref.min!==ref.max){
      if(/\beach\b/i.test(text)){result.scaleWarnings.push('Meat portions are specified per bird or piece. Review the number of pieces for your new total weight.');continue}
      edits.push({start:m.start,end:m.end,value:fmt(actual)+' lb'});
      measureMappings.push({...m,scaled:fmt(actual)+' lb',source:text});continue;
    }
    const lower=m.low*Number(actual)/ref.max,upper=m.high*Number(actual)/ref.min;
    const out=displayMeasure(lower,upper,m.unit);
    edits.push({start:m.start,end:m.end,value:out});
    measureMappings.push({...m,scaled:out,source:text});
   }
  }else if(isWet)result.scaleWarnings.push('Wet-brine quantities kept at the original recipe amounts.');
  else if(unsafeRx.test(text))result.scaleWarnings.push('Curing quantities were not automatically adjusted.');
  else result.scaleWarnings.push('Per-pound ingredient instructions remain rates; calculate from your actual meat weight.');
  if(!edits.length&&!isWet&&!unsafeRx.test(text)&&!/^\s*per\s*(?:lb|pound)\s*:/i.test(text)&&/^\s*(?:about\s+|approximately\s+)?\d/.test(text))result.scaleWarnings.push('Ingredient quantity needs manual review: '+text);
  if(edits.length && /^\s*\d+\s+(?:slices?|eggs?|pieces?|strips?|stalks?|sprigs?|heads?)\b/i.test(text)) {
   result.scaleWarnings.push('Review the original piece count separately; only measured quantities were scaled: '+text);
  }
  const view=richReplace(entry,edits);result.ingredientBlocks.push({...entry,...view});result.ingredients.push(view.text);
 }
 if(!result.ingredientBlocks.length)result.ingredients=[...(recipe.ingredients||[])];
 for(const step of recipe.steps||[]){
  const text=String(typeof step==='string'?step:step.text||'');
  const edits=rateEdits(text,Number(actual));
  const stepMeasures=edits.length?[]:parseMeasurements(text);
  for(let mi=0;mi<stepMeasures.length;mi++){
   const m=stepMeasures[mi],next=stepMeasures[mi+1];
   // A measurement's ingredient name ends before the NEXT measurement.
   // Without this boundary, repeated butter words can outscore the oil preceding it.
   const nearby=text.slice(m.end,next?next.start:Math.min(text.length,m.end+80)).toLowerCase();
   const options=measureMappings.filter(x=>x.unit===m.unit&&Math.abs(x.low-m.low)<.001&&Math.abs(x.high-m.high)<.001);
   const reviewMeasure=()=>result.scaleWarnings.push('Step '+(result.steps.length+1)+', measurement '+(mi+1)+' ('+m.original+'): use the original recipe to check this quantity. It could not be scaled reliably.');
   const ingredient=isChili && chiliIngredientFor(m.unit,text.slice(0,m.start),nearby);
   if(ingredient){
    const matches=options.filter(option=>ingredient.test(option.source));
    if(matches.length===1)edits.push({start:m.start,end:m.end,value:matches[0].scaled});
    else reviewMeasure();
    continue;
   }
   const scored=options.map(x=>{
    const nextInIngredient=parseMeasurements(x.source).find(y=>y.start>=x.end);
    const phrase=x.source.slice(x.end,nextInIngredient?nextInIngredient.start:Math.min(x.source.length,x.end+70)).toLowerCase();
    const words=phrase.match(/[a-z]{4,}/g)||[];
    const informative=words.filter(w=>!['about','approximately','optional','ground','fresh','dried','whole','large','small','medium','with','from','into','start','remaining','needed','divided','plain','homemade','until','cups','tablespoons'].includes(w));
    return {x,score:informative.filter(w=>nearby.includes(w)).length};
   }).filter(x=>x.score>0).sort((a,b)=>b.score-a.score);
   if(scored.length&&(!scored[1]||scored[0].score>scored[1].score))edits.push({start:m.start,end:m.end,value:scored[0].x.scaled});
   else if(options.length)reviewMeasure();
  }
  const view=richReplace(typeof step==='string'?{text:step}:step,edits);
  result.steps.push(typeof step==='string'?view.text:{...step,...view});
 }
 result.cookingBlocks=Array.isArray(recipe.cookingBlocks)?recipe.cookingBlocks.map(x=>({...x})):[];
 result.scaleWarnings=[...new Set(result.scaleWarnings)];
 if(measureMappings.length===0)result.scaleWarnings.push('No reliably measurable ingredients could be adjusted; review the original recipe.');
 return {recipe:result,warnings:result.scaleWarnings,changedIngredients:measureMappings.length,changedSteps:result.steps.filter((s,i)=>String(typeof s==='string'?s:s.text)!==String(typeof recipe.steps[i]==='string'?recipe.steps[i]:recipe.steps[i]?.text)).length};
}

/* Recipe-specific plans use real counts/servings instead of pretending they are weights. */
function isMeatRecipe(recipe){
 const rows=recipe?.ingredients||[];
 return rows.some(text=>/\b(?:chickens?|turkeys?|pork|beef|brisket|shrimp|salmon|tilapia|meat|wings?|drums?|steaks?|ribs?|patties|ground beef)\b/i.test(text)&&
 !/\b(?:stock|broth|extract|sauce|oil|powder|seasonings?|drippings?)\b/i.test(text));
}
function modeFor(recipe){
 const profile = profileFor(recipe);
 if (profile === 'chicken' || profile === 'turkey') return 'birds';
 if (['potatoes', 'shrimp', 'tilapia'].includes(profile)) return profile;
 return 'weight';
}
function planningDefaults(recipe){
 const mode=modeFor(recipe),ingredients=recipe?.ingredients||[];
 if(mode==='birds'){
  const first=ingredients.find(x=>/\b(?:turkeys?|chickens?|birds?)\b/i.test(x)&&/\blb\b/i.test(x))||'';
  const count=Number(/^\s*(\d+)\b/.exec(first)?.[1]||0);
  const r=first.match(/(\d+(?:\.\d+)?)\s*[-–—]\s*(\d+(?:\.\d+)?)\s*lb\s*each/i);
  const single=/(\d+(?:\.\d+)?)\s*lb\b/i.exec(first);
  const each=r?(Number(r[1])+Number(r[2]))/2:single?Number(single[1]):null;
  return {mode,birds:count,sizeLb:each,source:first};
 }
 if(mode==='potatoes'){
  const first=ingredients.find(x=>/\b(?:russet potatoes|baking potatoes)\b/i.test(x))||'';
  return {mode,potatoes:Number(/^\s*(\d+)/.exec(first)?.[1]||0),source:first};
 }
 if(mode==='tilapia'){
  const first=ingredients.find(x=>/\btilapia fillets?\b/i.test(x)&&/\boz\b/i.test(x))||'';
  const m=/^\s*(\d+)\s+tilapia fillets?\s*\(\s*(\d+(?:\.\d+)?)\s*[-–—]\s*(\d+(?:\.\d+)?)\s*oz\s+each\s*\)/i.exec(first);
  return {mode,fillets:m?Number(m[1]):null,sizeOz:m?(Number(m[2])+Number(m[3]))/2:null,source:first};
 }
 if(mode==='shrimp'){
  const first=ingredients.find(x=>/\bshrimp\b/i.test(x)&&/\d/.test(x))||'';
  const m=/(\d+)\s*[-–—]\s*(\d+)\s*(?:medium\s+or\s+large\s+)?shrimp/i.exec(first);
  const people=Number(/\bserves?\s*(\d+)\b/i.exec((recipe?.fullLines||[]).map(x=>x.text).join(' '))?.[1]||/\d+/.exec(String(recipe?.serve||''))?.[0]||0);
  return {mode,people:people||null,shrimpEach:m&&people?Math.round(((Number(m[1])+Number(m[2]))/2)/people):null,size:'medium',referenceCount:m?(Number(m[1])+Number(m[2]))/2:null,source:first};
 }
 return {mode};
}
function validPlan(plan){
 if(!plan||typeof plan!=='object')return false;
 if(plan.mode==='birds')return Number.isInteger(plan.birds)&&plan.birds>=1&&plan.birds<=12&&Number.isFinite(plan.sizeLb)&&plan.sizeLb>=.5&&plan.sizeLb<=40&&plan.birds*plan.sizeLb<=200;
 if(plan.mode==='potatoes')return Number.isInteger(plan.potatoes)&&plan.potatoes>=1&&plan.potatoes<=50;
 if(plan.mode==='tilapia')return Number.isInteger(plan.fillets)&&plan.fillets>=1&&plan.fillets<=30&&Number.isFinite(plan.sizeOz)&&plan.sizeOz>=2&&plan.sizeOz<=20;
 if(plan.mode==='shrimp')return Number.isInteger(plan.people)&&plan.people>=1&&plan.people<=30&&Number.isInteger(plan.shrimpEach)&&plan.shrimpEach>=1&&plan.shrimpEach<=30&&plan.people*plan.shrimpEach<=200&&['medium','large'].includes(plan.size);
 if(plan.mode==='weight')return Number.isFinite(plan.weight)&&plan.weight>=.1&&plan.weight<=200;
 return false;
}
function replaceText(value,replacement){
 const original=String(value?.text??value??'');
 const replaced=replacement(original);
 if(typeof replaced!=='string'||replaced===original)return value;
 // Retain the source's bold styling wherever the unchanged text remains.
 const pre=[...original].findIndex((c,i)=>c!==replaced[i]);
 const left=pre<0?Math.min(original.length,replaced.length):pre;
 let right=0;while(right<original.length-left&&right<replaced.length-left&&original[original.length-right-1]===replaced[replaced.length-right-1])right++;
 const view=richReplace(typeof value==='string'?{text:original}:value,[{start:left,end:original.length-right,value:replaced.slice(left,replaced.length-right)}]);
 return typeof value==='string'?view.text:{...value,...view};
}
function reviseDerived(result,ingredientRewrite,stepRewrite){
 const original=result.recipe,updated={...original};
 updated.ingredientBlocks=(original.ingredientBlocks||[]).map(b=>b.kind==='ingredient'?replaceText(b,ingredientRewrite):b);
 updated.ingredients=updated.ingredientBlocks.filter(b=>b.kind==='ingredient').map(b=>b.text);
 updated.steps=(original.steps||[]).map(s=>replaceText(s,stepRewrite));
 result.recipe=updated;
 result.changedSteps=updated.steps.filter((s,i)=>String(s?.text??s)!==String(original.steps[i]?.text??original.steps[i])).length+result.changedSteps;
 result.warnings=[...new Set(updated.scaleWarnings||result.warnings||[])];
 return result;
}
function scalePlan(recipe,plan,reference){
 if(!validPlan(plan))return {error:'Enter valid counts and sizes for this recipe.'};
 const mode=modeFor(recipe);
 if(plan.mode!==mode)return {error:'This recipe requires a different scaling input.'};
 if(mode==='weight'){
  const scaled=scale(recipe,reference,plan.weight);
  if(scaled.error||profileFor(recipe) !== 'chili')return scaled;
  // Chili has nested stock measures and retail bean cans. Match the exact
  // authoritative source phrases rather than guessing from nearby keywords.
  const ratioMin=plan.weight/reference.max,ratioMax=plan.weight/reference.min;
  const sourceStock=(recipe.ingredients||[]).find(x=>/\bbeef stock\b/i.test(x)&&/\bstart with 2 cups\b/i.test(x));
  const sourceBeans=(recipe.ingredients||[]).find(x=>/^\s*2\s+(?:standard\s+)?15 oz cans\b/i.test(x)&&/\bblack beans\b/i.test(x));
  if(!sourceStock||!sourceBeans){
   scaled.recipe.scaleWarnings.push('Chili stock or bean baseline differs from the verified recipe; review all quantities manually.');
   scaled.warnings=scaled.recipe.scaleWarnings;return scaled;
  }
  const canMin=Math.max(1,Math.ceil(2*ratioMin)),canMax=Math.max(canMin,Math.ceil(2*ratioMax));
  const cans=range(canMin,canMax);
  const fixPackage=s=>s.replace(/\b2\s+(?:standard\s+)?15\s+oz\s+cans\b/gi,cans+' standard 15 oz '+(canMax===1?'can':'cans'))
    .replace(/\b2\s+cans\s+black beans\s*\(15\s+oz\s+each\)/gi,cans+' '+(canMax===1?'can':'cans')+' black beans (15 oz each)')
    .replace(/\bboth drained and rinsed 15 oz cans\b/gi,'the '+cans+' drained and rinsed 15 oz '+(canMax===1?'can':'cans'));
  const fixStep=s=>fixPackage(s)
    .replace(/\bdivide among 7 bowls\b/gi,'divide among serving bowls');
  const changed=reviseDerived(scaled,fixPackage,fixStep);
  changed.recipe.scaleWarnings=[...new Set(changed.warnings.filter(w=>!/Package count must be checked separately.*15 oz cans.*black beans|Ingredient quantity needs manual review: 2 standard 15 oz cans/.test(w)))];
  changed.recipe.scaleWarnings.push('Bean quantities are rounded up to whole standard 15 oz cans ('+cans+'); adjust thickness and servings to taste. Original cooking times remain guidance, not multiplied.');
  changed.warnings=changed.recipe.scaleWarnings;
  return changed;
 }
 if(mode==='birds'){
  if(!reference)return {error:'No reliable original bird weight was found in the recipe.'};
  const defaults=planningDefaults(recipe);
  const total=plan.birds*plan.sizeLb;
  const scaled=scale(recipe,reference,total);
  if(scaled.error)return scaled;
  const oldCount=defaults.birds;
  if(!oldCount||!defaults.sizeLb)return {error:'This recipe does not clearly state the original bird count and size.'};
  const oldFirst=defaults.source;
  const meatName=profileFor(recipe)==='turkey'?'turkey':'chicken';
  const plural=plan.birds===1?meatName:meatName+'s';
  const birdPhrase=(s)=>{
   let out=s;
   if(s===oldFirst||(meatRx.test(s)&&/\blb\b/i.test(s)&&/^\s*\d+/.test(s))){
    out=out.replace(/^\s*\d+/,String(plan.birds)).replace(/\d+(?:\.\d+)?(?:\s*[-–—]\s*\d+(?:\.\d+)?)?\s*lb(?:\s*each)?/i,fmt(plan.sizeLb)+' lb each');
    if(plan.birds>1)out=out.replace(/\bwhole turkey\b/i,'whole turkeys').replace(/\bspatchcock chicken\b(?!s)/i,'spatchcock chickens');
   }
   if(plan.birds!==oldCount){
    out=out.replace(/\bboth (?:birds|chickens|turkeys)\b/gi,plan.birds===1?'the bird':'all '+plan.birds+' birds')
      .replace(/\bthe two birds\b/gi,plan.birds===1?'the bird':'the '+plan.birds+' birds')
      .replace(/\btwo birds\b/gi,plan.birds===1?'one bird':plan.birds+' birds');
   }
   return out;
  };
  const stepBirdPhrase=x=>{const p=birdPhrase(x);return meatName==='turkey'&&plan.birds>1?p.replace(/\bthe turkey\b/gi,'each turkey').replace(/\bthe bird\b/gi,'each bird'):p};
  const changed=reviseDerived(scaled,birdPhrase,stepBirdPhrase);
  changed.recipe.serve=plan.birds+' '+plural;
  changed.recipe.scaleInfo={kind:'batch',message:'Cook each bird to its verified internal-temperature targets. More birds may require separate batches or a larger cooker; do not multiply per-bird cooking time by the bird count. Size affects cooking time, so begin temperature checks early.',originalTime:true};
  if(plan.birds>oldCount)changed.warnings.push('Check cooker/grate capacity and airflow before cooking '+plan.birds+' birds.');
  changed.recipe.scaleWarnings=[...new Set(changed.warnings.filter(w=>!/Individual meat weights and piece counts|Ingredient quantity needs manual review:.*(?:chicken|turkey)/i.test(w)))];
  if((recipe.ingredients||[]).some(x=>/salt.*quantity not recorded/i.test(x)))changed.recipe.scaleWarnings.push('Dry-brine salt amount is not recorded in this recipe; no amount can be calculated.');
  changed.warnings=changed.recipe.scaleWarnings;
  return changed;
 }
 if(mode==='potatoes'){
  const original=planningDefaults(recipe).potatoes;
  if(!reference||!original)return {error:'Original potato portions could not be determined.'};
  const multiplier=plan.potatoes/original;
  const base=reference.max,scaled=scale(recipe,{min:base,max:base},base*multiplier);
  if(scaled.error)return scaled;
  const oldRx=new RegExp('\\b'+original+'(?=\\s+(?:large\\s+)?(?:russet\\s+)?potatoes\\b)','gi');
  const phrase=x=>x.replace(oldRx,String(plan.potatoes));
  const changed=reviseDerived(scaled,phrase,phrase);
  changed.recipe.serve=String(plan.potatoes);
  changed.recipe.scaleInfo={kind:'batch',message:'One potato per person. Baking each potato takes about the original time at the same size and oven temperature; additional racks or batches may require longer total elapsed time. Recheck tenderness and internal doneness.',originalTime:true};
  changed.recipe.scaleWarnings=changed.warnings.filter(w=>!/\bIngredient quantity needs manual review: \d+ large russet potatoes/i.test(w));
  changed.warnings=changed.recipe.scaleWarnings;
  return changed;
 }
 if(mode==='tilapia'){
  const defaults=planningDefaults(recipe);
  if(!defaults.fillets||!defaults.sizeOz)return {error:'Original fillet count and size must be recorded.'};
  const ratio=plan.fillets*plan.sizeOz/(defaults.fillets*defaults.sizeOz);
  const baseline=defaults.fillets*defaults.sizeOz/16;
  const scaled=scale(recipe,{min:baseline,max:baseline},baseline*ratio);
  if(scaled.error)return scaled;
  const originalLine=defaults.source;
  const fishLine=plan.fillets+' tilapia '+(plan.fillets===1?'fillet':'fillets')+' ('+fmt(plan.sizeOz)+' oz each)';
  const filletCount=new RegExp('\\b'+defaults.fillets+'\\s+tilapia fillets?\\b','gi');
  const rewrite=s=>/\btilapia fillets?\s*\([^)]*\boz\s+each\)/i.test(s)?s.replace(/\b\d+\s+tilapia fillets?\s*\([^)]*\boz\s+each\)/i,fishLine):s.replace(filletCount,plan.fillets+' tilapia '+(plan.fillets===1?'fillet':'fillets'));
  const changed=reviseDerived(scaled,rewrite,rewrite);
  changed.recipe.serve=String(plan.fillets);
  changed.recipe.scaleInfo={kind:'batch',message:'Prepare coating for '+plan.fillets+' fillets, each '+fmt(plan.sizeOz)+' oz. Size/thickness can affect cooking time: use the original oven setting and check the recipe’s doneness target. Additional trays may require batches.',originalTime:true};
  changed.recipe.scaleWarnings=[...new Set([...(changed.warnings||[]).filter(w=>!w.includes(originalLine)&&!/^Ingredient quantity needs manual review: 1 lime/.test(w)),
    'Seasoning and topping quantities scale with fillet count and average size; adjust coating coverage for unusually thick fillets.',
    'Original recipe uses 1 whole lime; leave it unchanged and adjust juice to taste.'])];
  changed.warnings=changed.recipe.scaleWarnings;
  return changed;
 }
 if(mode==='shrimp'){
  const defaults=planningDefaults(recipe),count=plan.people*plan.shrimpEach;
  const baseline=defaults.referenceCount;
  if(!Number.isFinite(baseline)||baseline<=0)return {error:'The recipe must state its original shrimp count to scale reliably.'};
  const scaled=scale(recipe,{min:baseline,max:baseline},count);
  if(scaled.error)return scaled;
  const shrimpRx=/\b\d+\s*[-–—]\s*\d+\s*(?:medium\s+or\s+large\s*)?shrimp\b/gi;
  const approxLime=()=>{
   const quarters=Math.max(1,Math.round((.5*count/baseline)*4));
   const whole=Math.floor(quarters/4),rem=quarters%4;
   const fraction=['','¼','½','¾'][rem];
   const qty=whole?(whole+(fraction?' '+fraction:'')):fraction;
   return 'about '+qty+' '+(quarters>4?'limes':'lime');
  };
  const shrimpRewrite=s=>s.replace(shrimpRx,count+' '+plan.size+' shrimp')
   .replace(/½\s+lime\b/gi,approxLime());
  const changed=reviseDerived(scaled,shrimpRewrite,shrimpRewrite);
  changed.recipe.serve=String(plan.people);
  changed.recipe.scaleInfo={kind:'batch',message:'Use '+count+' '+plan.size+' shrimp ('+plan.shrimpEach+' per person). Cook in uncrowded batches as necessary. The original sear times are per batch, not multiplied by shrimp count. Use the temperature target and visual cues in the original recipe.',originalTime:true};
  changed.recipe.scaleWarnings=[...new Set([...(changed.warnings||[]).filter(w=>!w.includes(defaults.source)),'The lime amount is rounded to a practical quarter-lime measure.','Seasonings use the midpoint ('+fmt(baseline)+' shrimp) of the original '+defaults.source+' range; adjust to taste. Shrimp size can affect how quickly each batch cooks.'])];
  changed.warnings=changed.recipe.scaleWarnings;
  return changed;
 }
 return {error:'Unsupported scaling mode.'};
}
return {scale,guide,number,parseMeasurements,modeFor,isMeatRecipe,planningDefaults,validPlan,scalePlan};
}
const api=createEngine();
if(typeof module!=='undefined'&&module.exports)module.exports={...api,createEngine,profileKey};
root.FireForkRecipeScaling=api;
})(typeof window!=='undefined'?window:globalThis);
