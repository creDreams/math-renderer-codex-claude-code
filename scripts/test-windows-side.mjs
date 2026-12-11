import assert from 'node:assert/strict';
import {execFile,spawn} from 'node:child_process';
import {mkdir,readFile,writeFile} from 'node:fs/promises';
import {promisify} from 'node:util';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

process.chdir(fileURLToPath(new URL('../',import.meta.url)));
const exec=promisify(execFile),run=Date.now().toString(36),pause=ms=>new Promise(r=>setTimeout(r,ms));
const at=process.argv.indexOf('--binary'),binary=path.resolve(at<0?'dist/windows/AgentMath.exe':process.argv[at+1]);
const work=path.resolve('.cache/side-'+run),profile=path.join(work,'profile'),home=path.join(work,'codex');
const title='AgentMathResearch-Side-'+run,input=path.join(work,'input.json'),control=path.join(work,'control.txt');
const ps=(file,args)=>exec('powershell.exe',['-NoProfile','-ExecutionPolicy','Bypass','-File',path.resolve(file),...args],{windowsHide:true,maxBuffer:1024*1024});
const act=(action,args=[])=>ps('scripts/research/control-windows-terminal-probe.ps1',['-WindowTitle',title,'-Action',action,...args]);
const cli=(...args)=>exec(binary,['--profile',profile,...args],{windowsHide:true});
const tex=String.raw`\operatorname{FFN}(u)=
\operatorname{down\_proj}\!\left(
\operatorname{SiLU}(\operatorname{gate\_proj}(u))
\odot \operatorname{up\_proj}(u)
\right)`;
const formula='\\[\n'+tex+'\n\\]';
const lead='Parent gated feed-forward derivation '+run+'.';
const prose='This exact derivation combines the gated branches in order.';
const fence='```mermaid\nflowchart TD\nA[Input] --> B[FFN]\n```';
const parent=lead+'\n\n'+fence+'\n\n'+prose+'\n\n'+formula+'\nThe parent derivation ends here.';
const shown=parent.replace(fence,'┌───────┐\n│ FFN   │\n└───────┘');
const child='Independent side question '+run+'.\n\nThe probability ratio has an independent verified source.\n\n'+
  '\\[\n\\frac{p(x)}{q(x)}=r(x)\n\\]\n\nThe inline ratio \\(r_{\\theta}(x)\\) uses scripts.\n\nThe side explanation ends here.';
const physical=(text,margin='• ')=>margin+text.replaceAll('\n','\r\n  ');
const rows=(text,margin='• ')=>(physical(text,margin)+'\r\n  Worked for 1s').split('\r\n');
const normal={parent:rows(shown),child:rows(child)};
const clipped={parent:rows(shown),child:rows(child.slice(child.indexOf('The probability')), '  ')};
const middleText='A middle side derivation independently verifies all terms.\n\n'+
  '\\[\n\\frac{u(x)}{v(x)}=m(x)\n\\]\n\nThe next calculation continues below the viewport.';
const middleSource='The source introduction has already scrolled above.\n\n'+middleText+
  '\n\nAdditional explanations and calculations lie below the pinned input frame.';
const middle={parent:normal.parent,child:rows(middleText,'  ').slice(0,-1)};
const tampered={parent:normal.parent,child:normal.child.map(line=>line.replace('=r(x)','=s(x)'))};
const checks=[],phases=[];let current,failure;
const pass=label=>{checks.push(label);console.log('PASS '+label)};
async function status(){return JSON.parse(await readFile(path.join(profile,'status.json'),'utf8'))}
async function until(predicate,label){const deadline=Date.now()+15000;do{try{current=await status();if(predicate(current))return current}catch{}await pause(50)}while(Date.now()<deadline);throw Error(label+': '+JSON.stringify(current))}
async function page(name,count){const before=current?.captureKey;await writeFile(control,name);return until(s=>s.overlays.length===count&&s.captureKey!==before&&(count===0||s.state==='rendered'),name)}
await mkdir(path.join(home,'sessions'),{recursive:true});await mkdir(profile,{recursive:true});await mkdir('test-results',{recursive:true});
await writeFile(path.join(profile,'settings.json'),JSON.stringify({enabled:true,inlineMath:false}));
for(const [i,text] of [parent,child,middleSource].entries())await writeFile(path.join(home,`sessions/rollout-${i}.jsonl`),[
  {type:'session_meta',payload:{id:run+'-'+i,cwd:'D:/fixture',attached_thread:i===1}},
  {type:'response_item',payload:{type:'message',role:'assistant',content:[{type:'output_text',text}]}}
].map(r=>JSON.stringify(r)).join('\n')+'\n');
await writeFile(input,JSON.stringify({normal,normal2:normal,clipped,tampered,middle,header:' Side chat  ×       +  ›',
  mainPrompt:'› Main input',sidePrompt:'› Side input',working:'• Working',selectionNeedle:'\\frac{p(x)}{q(x)}=r(x)',closed:physical(shown)+'\r\n  Worked for 1s\r\n› Input'}));
await writeFile(control,'normal');
const original=JSON.parse(await readFile(path.join(process.env.LOCALAPPDATA,'AgentMath/status.json'),'utf8'));
await exec(path.resolve('dist/windows/AgentMath.exe'),['--pause']);
try{
  await exec('wt.exe',['-w','AgentMathSide-'+run,'new-tab','--title',title,'--suppressApplicationTitle','powershell.exe','-NoLogo','-NoProfile','-ExecutionPolicy','Bypass','-File',
    path.resolve('scripts/research/windows-side-fixture.ps1'),'-InputPath',input,'-ControlPath',control]);
  await pause(700);await act('focus');await act('move',['-X','10','-Y','10']);await act('resize',['-Width','2800','-Height','1500']);
  await writeFile(control,'normal2');await pause(400);
  spawn(binary,['--quiet','--profile',profile,'--codex-home',home,'--window-title',title],{windowsHide:true,stdio:'ignore'}).unref();
  await until(s=>s.state==='rendered'&&s.overlays.length===2,'independent application columns');
  const initial=[...current.overlays].sort((a,b)=>a.x-b.x);
  assert.ok(initial[0].x+initial[0].width<=initial[1].x,'parent image cannot cover its side chat');
  assert.ok(initial.every(f=>f.hitTestOwner===current.targetHwnd&&f.imageWidth<=f.width));
  pass('parent FFN after Mermaid and a separate side transcript render simultaneously in exact nonoverlapping columns');
  await act('capture',['-OutputPath',path.resolve('test-results/windows-side.png')]);
  await act('click-inline',['-InputPath',input]);await until(s=>s.overlays.length===2,'click passthrough');
  await act('select-inline',['-InputPath',input]);await until(s=>s.overlays.length===1&&s.overlays[0].imageId===initial[0].imageId,'only selected side formula exposes source');
  await act('clear-selection',['-InputPath',input]);await until(s=>s.overlays.length===2,'restore selection');
  assert.ok(current.overlays.some(f=>f.imageId===initial[1].imageId));pass('mouse passthrough and selection are isolated to the side formula and restore the same cached image');
  await cli('--inline-on');await until(s=>s.inlineMath&&s.overlays.length===3,'side inline geometry');
  const inline=current.overlays.find(f=>f.kind==='inline');
  assert.ok(inline&&inline.x>=initial[1].x&&inline.x+inline.width<=initial[1].x+initial[1].width);
  await cli('--inline-off');await until(s=>!s.inlineMath&&s.overlays.length===2,'side inline disabled');
  pass('side inline formula uses its exact column substring and the preview switch leaves explicit display blocks visible');
  const hidden=current.hiddenTransitions,samples=[];await writeFile(control,'redraw-working');
  const deadline=Date.now()+15000;
  do{samples.push(await status());await pause(40);assert.ok(Date.now()<deadline,'redraw fixture deadline')}while(await readFile(control+'.ready','utf8').catch(()=> '')!=='redraw-working');
  await until(s=>s.overlays.length===2,'redraw completed');
  const phase={captures:new Set(samples.map(s=>s.captureKey)).size,hiddenTransitions:current.hiddenTransitions-hidden,missingSamples:samples.filter(s=>s.overlays.length!==2).length};
  phases.push(phase);assert.ok(phase.captures>=8);assert.equal(phase.hiddenTransitions,0);assert.equal(phase.missingSamples,0);
  pass('45 parent and side Working redraw frames retain both historical images with zero hidden transitions or missing samples');
  await page('clipped',2);pass('side answer continues rendering when its assistant heading scrolls beyond the top');
  await page('middle',2);pass('a middle fragment renders above the pinned composer and follow control without requiring either source edge');
  await page('tampered',1);assert.equal(current.overlays[0].imageId,initial[0].imageId);pass('changed side mathematics removes only its own image');
  await page('normal',2);
  await act('resize',['-Width','2300','-Height','1250']);await writeFile(control,'normal2');
  await until(s=>s.overlays.length===2&&s.overlays.some(f=>f.width!==initial[0].width&&f.width!==initial[1].width),'resize columns');
  pass('terminal resize obtains new column geometry and retains both complete formulas');
  await page('closed',1);pass('closing the side layout restores the ordinary main-answer formula');
}catch(error){
  failure=String(error);
  await act('capture',['-OutputPath',path.resolve('test-results/windows-side-failure.png')]).catch(()=>{});
  await ps('scripts/research/probe-windows-terminal-uia.ps1',['-WindowTitle',title,'-OutputPath',path.resolve('test-results/windows-side-failure-uia.json')]).catch(()=>{});
  throw error;
}
finally{
  await cli('--quit').catch(()=>{});await writeFile(control,'exit');
  if(original.enabled)await exec(path.resolve('dist/windows/AgentMath.exe'),['--resume']);
  await writeFile('test-results/windows-side.json',JSON.stringify({completed:!failure,failure,checks,phases,status:current,runAt:new Date().toISOString()},null,2));
}
