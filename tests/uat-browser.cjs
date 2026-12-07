'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const http = require('node:http');
const { chromium } = require('playwright-core');
const assets = ['index.html','privacy.html','recipe-scaling.js','meat-calculator-core.js'];
const docId = 'synthetic-cook-example';
const name = 'Synthetic skillet';
const literal = '<em data-synthetic>literal</em>';
const snap = {
  id: 'g-'+docId, docId, url:'https://docs.google.com/document/d/'+docId+'/edit',
  name, category:'Synthetic', status:'Fixture', ingredients:['1 cup water',literal],
  steps:['Stir for 2 minutes.','Rest for 5 minutes.'],
  cookingBlocks:[{kind:'heading',text:'Preparation'},{kind:'step',index:0},{kind:'step',index:1}]
};
const seed = {state:{cooks:[{id:'cook-synthetic',recipeId:snap.id,snapshot:snap,started:'2026-01-01T00:00:00Z',closed:false,done:[],notes:'',readings:[]}]}};
async function run(browser, url, width, height, mobile) {
  const ctx=await browser.newContext({viewport:{width,height},hasTouch:mobile,isMobile:mobile});
  const page=await ctx.newPage();
  let owner='synthetic-owner-a';
  const errors=[];
  let declineNext=false;
  page.on('pageerror',e=>errors.push(String(e)));
  page.on('dialog',d=>{console.log('Synthetic dialog: '+d.type()+' '+d.message());if(declineNext){declineNext=false;return d.dismiss();}return d.accept();});
  await ctx.route('**/*',route=>{
    const dest=new URL(route.request().url());
    if(dest.origin===new URL(url).origin) return route.continue();
    if(dest.hostname==='accounts.google.com') return route.fulfill({contentType:'application/javascript',body:'window.google={accounts:{oauth2:{hasGrantedAllScopes:()=>true,initTokenClient:({callback})=>({requestAccessToken:()=>callback({access_token:"synthetic-test",expires_in:3600})}),revoke:()=>{}}}};'});
    if(dest.hostname==='openidconnect.googleapis.com') return route.fulfill({json:{sub:owner}});
    if(dest.hostname==='sheets.googleapis.com') return route.fulfill({json:{values:[['Recipe','Google Doc']]}});
    return route.abort();
  });
  const signIn=async()=>{
    await page.getByRole('button',{name:'Sign in with Google',exact:true}).click();
    await page.waitForFunction(()=>document.querySelector('#googleStatus').textContent.includes('0 linked recipes'));
  };
  const importFile=async data=>{
    await page.locator('#backupFile').setInputFiles({name:'synthetic.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(data))});
    await page.getByRole('heading',{name,exact:true}).waitFor();
  };
  try {
    await page.goto(url); await signIn(); await importFile(seed);
    const metrics=await page.evaluate(()=>{
      const panel=[...document.querySelectorAll('.layout .panel')];
      const find=title=>panel.find(el=>el.querySelector('h2')?.textContent.startsWith(title));
      const ing=find('Ingredients'), steps=find('Cooking steps'),log=find('Temperature log');
      const box=el=>({x:el.getBoundingClientRect().x,y:el.getBoundingClientRect().y,height:el.getBoundingClientRect().height});
      return {width:document.documentElement.clientWidth,scroll:document.documentElement.scrollWidth,ing:box(ing),steps:box(steps),log:box(log),target:box(steps.querySelector('label.step')).height,ingFont:getComputedStyle(ing.querySelector('.step')).fontSize,stepFont:getComputedStyle(steps.querySelector('.step')).fontSize};
    });
    assert.ok(metrics.scroll<=width&&metrics.width===width,JSON.stringify(metrics));
    assert.ok(mobile?metrics.ing.y<metrics.steps.y&&metrics.ing.x===metrics.steps.x:metrics.ing.x<metrics.steps.x&&Math.abs(metrics.ing.y-metrics.steps.y)<2,JSON.stringify(metrics));
    assert.ok(metrics.log.y>metrics.steps.y&&Math.abs(metrics.log.x-metrics.steps.x)<2);
    assert.ok(metrics.target>=24); assert.equal(metrics.ingFont,metrics.stepFont);
    assert.equal(await page.getByRole('checkbox').count(),2);
    assert.equal(await page.getByRole('heading',{name:'Preparation'}).count(),1);
    assert.equal(await page.getByText(literal,{exact:true}).count(),1);
    assert.equal(await page.locator('[data-synthetic]').count(),0);
    if(process.env.RAPID_INPUT==='1'){
      // A second writer briefly holds the same browser Web Lock while the user advances to another input.
      await page.evaluate(async()=>{
        const key=Object.keys(localStorage).find(k=>k.startsWith('fireFork:p1-p2-uat-v1:'));
        await new Promise(locked=>{navigator.locks.request(key,()=>{locked();return new Promise(done=>{window.releaseTestLock=done;});});});
      });
      const rapidLabel=page.locator('label.step').first();
      if(mobile) await rapidLabel.tap(); else await rapidLabel.click();
      await page.locator('#notes').fill('Rapid input');
      await page.locator('#m').fill('140');
      assert.equal(await page.locator('#m').inputValue(),'140');
      await page.evaluate(()=>window.releaseTestLock());
      await page.locator('label.step.done').waitFor();
      await page.evaluate(()=>writeQueue);
      const values=await page.evaluate(()=>({visibleMeat:document.querySelector('#m').value,visibleNote:document.querySelector('#notes').value,savedMeat:active().draft?.m,savedNote:active().notes}));
      console.log('Rapid interaction after other writer releases lock',JSON.stringify(values));
      await page.getByRole('button',{name:'Log reading'}).click();
      await page.evaluate(()=>writeQueue);
      const recorded=await page.evaluate(()=>active().readings.some(row=>row.meat===140));
      console.log('Rapid interaction recorded reading:',recorded);
      assert.deepEqual(values,{visibleMeat:'140',visibleNote:'Rapid input',savedMeat:'140',savedNote:'Rapid input'});
      assert.equal(recorded,true);
      return;
    }
    const label=page.locator('label.step').first();
    if(mobile) await label.tap(); else await label.click();
    await page.locator('label.step.done').waitFor();
    assert.equal(await page.getByRole('checkbox').first().isChecked(),true);
    await page.locator('#notes').fill('Synthetic recovery note.');
    await page.locator('#m').fill('140');
    await page.getByRole('button',{name:'Log reading'}).click();
    await page.waitForFunction(()=>document.querySelector('tbody').innerText.includes('140'));
    await page.reload(); await signIn();
    assert.equal(await page.getByRole('checkbox').first().isChecked(),true);
    assert.equal(await page.locator('#notes').inputValue(),'Synthetic recovery note.');
    assert.ok((await page.locator('tbody').textContent()).includes('140'));
    // Chromium renders the same active report that the user can inspect and print.
    await page.locator('button[onclick="finishPDF()"]').click();
    await page.locator('#printCookReport').waitFor();
    await page.locator('#printCookReport').click();
    const pdf=await page.pdf({format:'A4',printBackground:true});
    const printed=require('node:child_process').execFileSync('pdftotext',['-layout','-','-'],{input:pdf,encoding:'utf8'}).replace(/\s+/g,' ');
    for(const value of [name,'Ingredients','1 cup water','Cooking steps','Stir for 2 minutes.','Rest for 5 minutes.','Temperature log','140','Cook notes','Synthetic recovery note.']) {
      assert.ok(printed.includes(value),'Printed report is missing '+value);
    }
    assert.ok(!printed.includes('Ask ChatGPT'),'Printed dashboard controls');
    const savedDialog=page.waitForEvent('dialog');
    declineNext=true;
    await page.locator('#confirmPrintedCook').click();
    assert.equal((await savedDialog).type(),'confirm');
    // Canceling the close confirmation returns straight to the original cook.
    await page.locator('#openCookReport').waitFor();
    await page.locator('#openCookReport').click();
    await page.locator('#returnToCook').click();
    await page.getByRole('heading',{name,exact:true}).waitFor();
    assert.equal(await page.locator('#notes').inputValue(),'Synthetic recovery note.');
    await page.reload(); await signIn();
    assert.equal(await page.getByRole('checkbox').first().isChecked(),true);
    assert.equal(await page.locator('#notes').inputValue(),'Synthetic recovery note.');
    assert.ok((await page.locator('tbody').textContent()).includes('140'));
    console.log('PASS '+width+'px Chromium PDF contains all report sections, method, reading and notes. Cancel preserved cook after reload.');
    const downloaded=page.waitForEvent('download');
    await page.getByRole('button',{name:'Export cook backup'}).click();
    const backup=JSON.parse(await fs.readFile(await (await downloaded).path(),'utf8'));
    assert.deepEqual(backup.state.cooks[0].done,[0]);
    assert.equal(backup.state.cooks[0].readings.length,1);
    await page.getByRole('button',{name:'Sign out',exact:true}).click();
    owner='synthetic-owner-b'; await signIn();
    assert.equal(await page.getByRole('heading',{name:'No active cooks'}).count(),1);
    assert.equal(await page.getByRole('heading',{name,exact:true}).count(),0);
    await importFile(backup);
    assert.equal(await page.getByRole('checkbox').first().isChecked(),true);
    assert.equal(await page.locator('#notes').inputValue(),'Synthetic recovery note.');
    assert.deepEqual(errors,[]);
    console.log('PASS '+width+'x'+height+' layout, controls, escaping, refresh, JSON export/import, mock-account separation. '+JSON.stringify(metrics));
  } finally { await ctx.close(); }
}
(async()=>{
 const server=http.createServer(async(req,res)=>{
   const slug=new URL(req.url,'http://localhost').pathname.replace(/^\/p1-p2-uat\//,'')||'index.html';
   if(!assets.includes(slug)){res.writeHead(404);return res.end();}
   res.setHeader('Content-Type',slug.endsWith('.js')?'text/javascript':'text/html; charset=utf-8');
   res.end(await fs.readFile('p1-p2-uat/'+slug));
 });
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
 let browser;
 try {
   browser=await chromium.launch({executablePath:'/usr/bin/google-chrome',headless:true});
   const url='http://127.0.0.1:'+server.address().port+'/p1-p2-uat/';
   for(const [width,height,mobile] of [[320,720,true],[390,844,true],[1280,900,false]]) await run(browser,url,width,height,mobile);
 } finally { if(browser)await browser.close();server.close(); }
})().catch(e=>{console.error(e);process.exitCode=1;});
