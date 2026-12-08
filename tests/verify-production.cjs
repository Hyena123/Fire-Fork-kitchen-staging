'use strict';
const assert=require('node:assert/strict');
const crypto=require('node:crypto');
const {chromium}=require('playwright-core');
const [sha]=process.argv.slice(2);
assert.match(sha,/^[a-f0-9]{40}$/);
const root='https://hyena123.github.io/Fire-Fork-kitchen/';
const deadline=Date.now()+3*60*1000;
async function bytes(url){const r=await fetch(url,{cache:'no-store'});assert.equal(r.status,200,url);return Buffer.from(await r.arrayBuffer());}
(async()=>{
  const matches=[];
  for(const path of ['index.html','privacy.html','meat-calculator-core.js','recipe-scaling.js']){
    const expected=await bytes('https://raw.githubusercontent.com/Hyena123/Fire-Fork-kitchen/'+sha+'/'+path);
    let live;
    do {
      live=await bytes(root+path+'?verify='+sha+'&t='+Date.now());
      if(expected.equals(live))break;
      if(Date.now()>=deadline)break;
      await new Promise(resolve=>setTimeout(resolve,5000));
    }while(true);
    assert.ok(expected.equals(live),'Published bytes differ: '+path);
    if(path==='index.html'){
      const html=live.toString();
      assert.ok(html.includes("'fireFork:v2:'"),'Production cook key missing');
      assert.ok(!html.includes('fireFork:p1-p2-uat-v1:')&&!html.includes('P1 &amp; P2 UAT')&&!html.includes('STAGING TEST SITE'),'Staging configuration in production');
      for(const id of ['printCookReport','returnToCook','confirmPrintedCook']) assert.ok(html.includes('id="'+id+'"'));
    }
    matches.push([path,crypto.createHash('sha256').update(live).digest('hex')]);
  }
  console.log('Verified live SHA-256 matches pinned production revision '+sha+' '+JSON.stringify(matches));
  const browser=await chromium.launch({executablePath:'/usr/bin/google-chrome',headless:true});
  try{
    const page=await browser.newPage();const errors=[];
    page.on('pageerror',err=>errors.push(err.message));
    await page.goto(root+'?smoke='+sha,{waitUntil:'domcontentloaded'});
    await page.getByRole('heading',{name:'You’re signed out'}).waitFor();
    await page.getByRole('button',{name:'Sign in with Google'}).waitFor();
    assert.equal(await page.getByRole('checkbox').count(),0);
    assert.equal(await page.locator('#tabs').innerText(),'');
    assert.equal(await page.locator('#printReport').innerText(),'');
    assert.ok(!(await page.locator('body').innerText()).includes('UAT · STAGING'));
    assert.equal(await page.evaluate(()=>Object.keys(localStorage).filter(k=>k.startsWith('fireFork:')).length),0);
    assert.deepEqual(errors,[]);
    console.log('PASS live signed-out production dashboard, sign-in control, empty saved-cook and report areas, no staging banner, no new cook storage or script exceptions');
  }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
