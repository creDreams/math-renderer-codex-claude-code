import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,mkdir,writeFile,readFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {DatabaseSync} from 'node:sqlite';
import {renderCodexInline,assistantTextMatches} from '../packages/adapter-codex/src/inline-math.js';
import {matchCodexText} from '../packages/adapter-codex/src/matcher.js';
import {HistoryIndex} from '../packages/adapter-codex/src/history-index.js';
import {NativeAnalyzer} from '../packages/windows-companion/src/analyzer.js';

const matrix=String.raw`\begin{bmatrix}a\\ b\end{bmatrix}\cos\phi
+
\begin{bmatrix}-b\\ a\end{bmatrix}\sin\phi
=
\begin{bmatrix}
\cos\phi & -\sin\phi\\
\sin\phi & \cos\phi
\end{bmatrix}
\begin{bmatrix}a\\ b\end{bmatrix}.`;
const product=String.raw`\widetilde Q\widetilde K^\top`;
const block=(tex:string)=>'\\[\n'+tex+'\n\\]';
const source='**比较逐元素旋转和矩阵表示，保持两者的数学等价关系。** 使用 `x * cos + rotated * sin`，其中 `*` 表示逐元素乘法。\n\n'+
  block(matrix)+'\n\n'+String.raw`之后计算 **\(\widetilde Q\widetilde K^\top\)**，得到旋转后的点积分数。`+' [Reference](https://example.org/rotation)';
const shown='比较逐元素旋转和矩阵表示，保持两者的数学等价关系。 使用 x * cos + rotated * sin，其中 * 表示逐元素乘法。\n\n'+
  block(matrix)+'\n\n之后计算 Q̃K̃^{⊤}，得到旋转后的点积分数。 Reference';
const session={id:'rotation',file:'synthetic',cwd:'D:/fixture',assistant:[source]};
const physical=(text:string,margin='• ')=>margin+text.replaceAll('\n','\r\n  ');
const page=(text=shown)=>physical(text)+'\r\n  Worked for 18s • 15:51\r\n› Input';
const request={type:'analyze' as const,id:1,width:2000,rowHeight:28,foreground:'#cccccc',background:'#0c0c0c'};

test('Codex accent predictions match all upstream aliases while retaining single-grapheme limits',()=>{
  for(const [command,accent] of Object.entries({hat:'\u0302',widehat:'\u0302',bar:'\u0304',tilde:'\u0303',widetilde:'\u0303',vec:'\u20d7',dot:'\u0307',ddot:'\u0308'})){
    assert.equal(renderCodexInline(`\\${command}{Q}`),'Q'+accent,command);
    assert.equal(renderCodexInline(`\\${command}{QR}`),undefined,'multi-letter accents are not guessed');
  }
  assert.equal(renderCodexInline(product),'Q̃K̃^{⊤}');
  assert.equal(renderCodexInline(String.raw`\widetilde{\alpha}_{t}`),'α̃ₜ');
  assert.ok(assistantTextMatches(String.raw`先计算 \(\widetilde Q\widetilde K^\top\)，然后结束。`,'先计算 Q̃K̃^{⊤}，然后结束。'));
  for(const tex of [String.raw`\widetilde{}`,String.raw`\widetilde{ }`,String.raw`\widetilde{QR}`,String.raw`\widetilde{Q`,String.raw`\unknownaccent{Q}`])
    assert.equal(renderCodexInline(tex),undefined);
});

test('a converted widetilde inline expression no longer prevents its neighboring rotation matrix from producing PNG',()=>{
  const analyzer=new NativeAnalyzer();let identity:string|undefined;
  for(const inlineMath of [false,true,false]){
    let result=analyzer.analyze({...request,text:page(),inlineMath},[session]);
    for(let i=0;result.pendingRender&&i<10;i++)result=analyzer.analyze({...request,text:page(),inlineMath},[session]);
    assert.equal(result.state,'matched');assert.equal(result.skipped,0);
    const image=result.formulas.find(f=>f.kind!=='inline')!;
    assert.ok(image,'the explicitly wrapped block is independent of the preview switch');
    const png=Buffer.from(image.png,'base64');
    assert.equal(png.readUInt32BE(16),image.width);assert.equal(png.readUInt32BE(20),image.height);
    assert.ok(image.width>500&&image.height>70);
    assert.equal(matchCodexText(page(),[session]).regions[0]!.tex,matrix,'the original matrix TeX is retained');
    if(identity)assert.equal(image.imageId,identity);else identity=image.imageId;
  }
  for(const changed of [shown.replace('Q̃K̃','QK̃'),shown.replace('Q̃K̃','Q̃J̃'),shown.replace('cos\\phi & -','cos\\phi & +'),
    shown.replace('逐元素乘法','矩阵乘法'),shown.replace('x * cos','x / cos')])
    assert.equal(analyzer.analyze({...request,text:page(changed)},[session]).formulas.length,0);
  assert.equal(matchCodexText(page().replace('• ','› '),[session]).regions.length,0);
  assert.equal(matchCodexText(page(),[session,{...session,id:'duplicate'}]).state,'ambiguous');
});

test('matrix visibility, unchanged cached images and code protection survive accent-bearing context',()=>{
  const lines=shown.split('\n'),start=lines.indexOf('\\['),end=lines.indexOf('\\]');
  for(const height of [4,8,12,20])for(let top=0;top<=end+1;top++){
    const text=physical(lines.slice(top,top+height).join('\n'),top?'  ':'• ');
    const context=top?physical(lines.slice(0,top).join('\n'))+'\r\n':'';
    const match=matchCodexText(text,[session],context);
    assert.equal(match.regions.length,top<=start&&top+height>end?1:0,`top=${top}, height=${height}`);
  }
  const analyzer=new NativeAnalyzer(),first=analyzer.analyze({...request,text:page()},[session]);
  for(let i=0;i<12;i++){
    const text=page()+'\r\n'+(i%2?'◦':'•')+` Working (${i}s • esc to interrupt)`;
    const next=analyzer.analyze({...request,text},[session]);
    assert.deepEqual(next.formulas,first.formulas);assert.equal(next.metrics.imageMisses,0);
  }
  const code=source+'\n\n```tex\n'+block(matrix)+'\n'+product+'\n```';
  const screen=shown+'\n\n'+block(matrix)+'\n'+product;
  assert.equal(matchCodexText(page(screen),[{...session,assistant:[code]}]).regions.length,1);
  assert.equal(matchCodexText(page(screen.replaceAll(product,'Q̃K̃^{⊤}')),[{...session,assistant:[code]}]).regions.length,0,
    'a hidden code fence cannot authorize converting literal code accents');
});

test('new native accent keys rebuild unchanged v4 histories and remain available after restart',async()=>{
  const root=await mkdtemp(path.join(tmpdir(),'math-accent-'));let index:HistoryIndex|undefined;
  try{
    const home=path.join(root,'codex'),cache=path.join(root,'cache');await mkdir(path.join(home,'sessions'),{recursive:true});
    const text='This historical answer verifies the rotated attention product independently.\n\n'+block(product)+'\n\nThe result retains the original query, key and transpose.';
    const file=path.join(home,'sessions/rollout-accent.jsonl'),record=[
      {type:'session_meta',payload:{id:'accent-history',cwd:'D:/fixture'}},
      {type:'response_item',payload:{type:'message',role:'assistant',content:[{type:'output_text',text}]}}
    ].map(r=>JSON.stringify(r)).join('\n')+'\n';
    await writeFile(file,record);
    for(const inline of [false,true]){
      index=new HistoryIndex(home,cache,inline);await index.scan();await index.close();
      const current=index.databaseFile;assert.match(current,/-v5-/);
      const legacy=current.replace('-v5-','-v4-');await writeFile(legacy,await readFile(current));
      const old=new DatabaseSync(legacy);old.exec('DELETE FROM formulas');old.close();
      const previous=await readFile(legacy);await rm(current);
      index=new HistoryIndex(home,cache,inline);await index.scan();
      const view=page(text.replace(block(product),'Q̃K̃^{⊤}'));
      const resolved=await index.resolve(view);
      assert.equal(resolved.match.state,'matched');assert.equal(resolved.match.regions.length,inline?1:0);
      await index.close();index=new HistoryIndex(home,cache,inline);await index.scan();
      assert.equal(index.metrics.indexReadBytes,0);assert.equal((await index.resolve(view)).match.state,'matched');
      assert.deepEqual(await readFile(legacy),previous);assert.equal(await readFile(file,'utf8'),record);
      await index.close();
    }
  }finally{await index?.close();await rm(root,{recursive:true,force:true});}
});
