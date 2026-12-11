import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,mkdir,writeFile,rm} from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import {NativeAnalyzer} from '../packages/windows-companion/src/analyzer.js';
import {matchCodexText} from '../packages/adapter-codex/src/matcher.js';
import {HistoryIndex} from '../packages/adapter-codex/src/history-index.js';
import {resolvePanels,validatePanels} from '../packages/windows-companion/src/panels.js';

const ffn=String.raw`\operatorname{FFN}(u)=
\operatorname{down\_proj}\!\left(
\operatorname{SiLU}(\operatorname{gate\_proj}(u))
\odot \operatorname{up\_proj}(u)
\right)`;
const block=(tex:string)=>'\\[\n'+tex+'\n\\]';
const lead='This verified explanation compares the two branches of a gated feed-forward network.';
const after='The diagram above describes the layers. The following exact derivation describes how the gated branches combine.';
const end='Each token uses these same three matrices to compute its own independent update.';
const diagram='┌───────────┐\n│ FFN layer │\n└───────────┘';
const fence='```mermaid\nflowchart TD\n  A[FFN layer] --> B[Output]\n```';
const source=lead+'\n\n'+fence+'\n\n'+after+'\n\n'+block(ffn)+'\n\n'+end;
const shown=source.replace(fence,diagram);
const session={id:'ffn-source',file:'synthetic',cwd:'D:/fixture',assistant:[source]};
const physical=(text:string,margin='• ')=>margin+text.replaceAll('\n','\r\n  ');
const input={type:'analyze' as const,id:1,width:1800,rowHeight:28,foreground:'#cccccc',background:'#0c0c0c'};

test('FFN after a rendered Mermaid diagram reaches complete PNG without treating graph text as TeX',()=>{
  const analyzer=new NativeAnalyzer(),text=physical(shown)+'\r\n  Worked for 1s\r\n› Input';
  const result=analyzer.analyze({...input,text},[session]);
  assert.equal(result.state,'matched');assert.equal(result.formulas.length,1);assert.equal(result.skipped,0);
  const image=result.formulas[0]!;const png=Buffer.from(image.png,'base64');
  assert.equal(png.readUInt32BE(16),image.width);assert.ok(image.width>600);
  for(const edit of [text.replace('gated branches combine','unrelated things differ'),text.replace('down\\_proj','other\\_proj'),
    text.replace('└───────────┘','not a diagram border'),text.replace('• ','› ')])
    assert.equal(analyzer.analyze({...input,text:edit},[session]).formulas.length,0);
  assert.equal(analyzer.analyze({...input,text},[session,{...session,id:'another'}]).state,'ambiguous');
  assert.equal(analyzer.analyze({...input,text:text.replace('• ','• Ran a command\r\n  ')},[session]).formulas.length,0);
});

test('rendered Mermaid suffix remains exact and visible independently at each row; generic code never acquires this path',()=>{
  const lines=shown.split('\n'),start=lines.indexOf('\\['),endRow=lines.indexOf('\\]');
  for(const height of [3,6,10,18,30])for(let top=0;top<=endRow;top++){
    const displayed=lines.slice(top,top+height).join('\n');
    const leading=top?physical(lines.slice(0,top).join('\n'))+'\r\n':'';
    const result=matchCodexText(physical(displayed,top?'  ':'• '),[session],leading);
    assert.equal(result.regions.length,top<=start&&top+height>endRow?1:0,`top=${top}, height=${height}`);
  }
  const text=physical(shown)+'\r\n  Worked for 1s\r\n› Input';
  for(const language of ['text','python','javascript'])
    assert.equal(matchCodexText(text,[{...session,assistant:[source.replace('```mermaid','```'+language)]}]).regions.length,0);
  const literal=source+'\n\n```tex\n'+block(ffn)+'\n```';
  const literalShown=shown+'\n\n'+block(ffn);
  const result=matchCodexText(physical(literalShown)+'\r\n  Worked for 1s',[{...session,assistant:[literal]}]);
  assert.equal(result.regions.length,1,'a later hidden code fence still protects an identical equation');
});

test('verified side frame supports a clipped assistant tail and preserves roles, literal code and unknown-session rejection',()=>{
  const side='An independent side explanation gives the objective.\n\nThe complete visible context identifies this mathematical objective uniquely.\n\n'+block('p(x)=\\frac{x^2}{Z}')+'\n\nThe conclusion is unchanged.';
  const s={...session,id:'side',assistant:[side]};
  const tail=side.slice(side.indexOf('The complete'));
  const page=physical(tail,'  ')+'\r\n  Worked for 1s\r\n› Ask a side question\r\n  GPT model status';
  assert.equal(matchCodexText(page,[s],'',false).regions.length,0,'ordinary unknown-role text has no new bypass');
  assert.equal(matchCodexText(page,[s],'',false,true).regions.length,1);
  assert.equal(matchCodexText(page.replace('x^2','x^3'),[s],'',false,true).regions.length,0);
  assert.equal(matchCodexText(page.replace('  The complete','› The complete'),[s],'',false,true).regions.length,0);
  const code={...s,assistant:['Only a code example follows.\n```text\n'+tail+'\n```']};
  assert.equal(matchCodexText(page,[code],'',false,true).regions.length,0);
  assert.equal(matchCodexText(page,[s,{...s,id:'copy'}],'',false,true).state,'ambiguous');
});

test('side panels resolve different source sessions independently from persistent history and validate every panel boundary',async()=>{
  const root=await mkdtemp(path.join(os.tmpdir(),'math-side-'));let index:HistoryIndex|undefined;
  try{
    const home=path.join(root,'codex');await mkdir(path.join(home,'sessions'),{recursive:true});
    const sources=[source,'This is the independent side conversation; do not confuse its provenance with the parent.\n\n'+block('a^2+b^2=c^2')+'\n\nThe side derivation ends here.'];
    for(const [i,text] of sources.entries())await writeFile(path.join(home,`sessions/rollout-${i}.jsonl`),[
      {type:'session_meta',payload:{id:'thread-'+i,cwd:'D:/fixture',attached_thread:i===1}},
      {type:'response_item',payload:{type:'message',role:'assistant',content:[{type:'output_text',text}]}}
    ].map(r=>JSON.stringify(r)).join('\n')+'\n');
    index=new HistoryIndex(home,path.join(root,'cache'));await index.scan();
    const displays=[shown,sources[1]!].map(t=>physical(t)+'\r\n  Worked for 1s\r\n› Input');
    const rows=displays.map(t=>t.split(/\r?\n/).length),text=displays.join('\r\n');
    const panels=validatePanels(text,[{startRow:0,endRow:rows[0]!-1,width:1400},{startRow:rows[0],endRow:rows[0]!+rows[1]!-1,width:900}])!;
    const result=await resolvePanels(text,panels,t=>index!.resolve(t,'',undefined,true));
    assert.equal(result.pending,false);assert.deepEqual(result.panels!.map(p=>[p.resolution.match.state,p.resolution.match.regions.length]),[['matched',1],['matched',1]]);
    const changed=await resolvePanels(text.replace('a^2+b^2','a^2-b^2'),panels,t=>index!.resolve(t,'',undefined,true));
    assert.equal(changed.panels![0]!.resolution.match.regions.length,1);
    assert.equal(changed.panels![1]!.resolution.match.regions.length,0);
    for(const invalid of [[],[{startRow:0,endRow:1,width:900}],panels.map(p=>({...p,startRow:0})),panels.map(p=>({...p,width:Infinity}))])
      assert.throws(()=>validatePanels(text,invalid));
  }finally{index?.close();await rm(root,{recursive:true,force:true});}
});

test('pinned side composer and follow control do not require the whole answer or its final line in view',()=>{
  const answer='A unique side derivation explains all steps in order.\n\n'+
    Array.from({length:6},(_,i)=>`The independently verified explanation for step ${i} preserves every operand.\n\n${block(`p_${i}(x)=x^{${i+2}}/Z`)}\n\n`).join('')+
    'The final conclusion lies below many scroll positions.';
  const s={...session,id:'long-side',assistant:[answer]},lines=answer.split('\n');
  for(const height of [9,15,25])for(let top=0;top<lines.length;top++){
    const slice=lines.slice(top,top+height),body=physical(slice.join('\n'),top?'  ':'• ');
    // Independently enumerate complete opening/closing pairs in this viewport.
    let expected=0,open=false;
    for(const line of slice){if(line==='\\[')open=true;else if(line==='\\]'){if(open)expected++;open=false;}}
    const hints=['','             New activity · ↓ Back to bottom · esc\r\n','             ↓ Back to bottom\r\n'];
    for(const hint of hints){
      const page=' Side chat × + ›\r\n'+body+'\r\n'+hint+'\r\n› Side draft\r\n  GPT model status';
      const match=matchCodexText(page,[s],'',false,true);
      assert.equal(match.regions.length,expected,`top=${top},height=${height},hint=${hint.trim()}`);
      assert.equal(matchCodexText(page.replaceAll('/Z','/Other'),[s],'',false,true).regions.length,0);
    }
  }
});
