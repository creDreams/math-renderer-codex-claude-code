import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp, mkdir, writeFile, rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {HistoryIndex} from '../packages/adapter-codex/src/history-index.js';
import {matchCodexText} from '../packages/adapter-codex/src/matcher.js';
import {markdownPresentations} from '../packages/adapter-codex/src/markdown-presentation.js';
import {NativeAnalyzer} from '../packages/windows-companion/src/analyzer.js';

const level = String.raw`\boxed{
k=\left\lfloor k_0+\log_2
\left(\frac{\sqrt{wh}}{224}\right)
\right\rfloor
}`;
const substituted = level.replace('k_0', '4');
const block = (tex: string) => '\\[\n' + tex + '\n\\]';
const header = 'The pyramid model selects a feature map for each proposal.';
const url = 'https://example.org/paper#page=4';
const link = '[Pyramid paper](' + url + ')';
const renderedLink = 'Pyramid paper (' + url + ')';
const section = '## Choosing a feature level\n\nThe scale and the reference level determine the following result.';
const table = '| 参数 | 说明 |\n|---|---|\n| \\(k_0\\) | 基准层 |\n| \\(\\sqrt{wh}\\) | 目标尺度 |';
const tableText = ' 参数   说明\n━━━━━━  ━━━━━━━\n k₀     基准层\n──────  ───────\n √(wh)  目标尺度';
const original = [header, link, '---', section, block(level), table, '代入 \\(k_0=4\\)：', block(substituted), 'End of the derivation.'].join('\n\n');
const screen = [header, renderedLink, '———', section, block(level), tableText, '代入 k₀=4：', block(substituted), 'End of the derivation.'].join('\n\n');
const unexpected = screen.replace(renderedLink, '⟪A future terminal citation layout⟫').replace('———','· · ·');
const session = (message = original) => ({id:'levels', cwd:'D:/fixture', file:'synthetic', assistant:[message]});
const physical = (text: string, start = '• ') => start + text.replaceAll('\n','\r\n  ');
const page = (text: string) => physical(text) + '\r\n  Worked for 5s\r\n› Input';
const request = {type:'analyze' as const,id:1,width:1800,rowHeight:28,foreground:'#cccccc',background:'#0c0c0c'};

test('Codex link destinations and thematic rules verify exactly, even with code, headings and raw TeX', () => {
  const sample = [header,link,'---','## **A question**','~~~text\n---\n'+link+'\n~~~',block('x\n---\ny')].join('\n\n');
  const forms = markdownPresentations(sample,session().cwd);
  assert.ok(forms.includes([header,renderedLink,'———','## A question','~~~text\n---\n'+link+'\n~~~',block('x\n---\ny')].join('\n\n')));
  assert.ok(forms.every(f => f.includes('~~~text\n---\n'+link+'\n~~~') && f.includes(block('x\n---\ny'))));
  const plain = [header,link,'---',block(level)].join('\n\n');
  const seen = [header,renderedLink,'———',block(level)].join('\n\n');
  const check = (text: string) => matchCodexText(page(text),[session(plain)]).regions.length;
  assert.equal(check(seen),1);
  for (const changed of [seen.replace('page=4','page=5'),seen.replace('Pyramid paper','Other paper'),seen.replace('———','unexpected')])
    assert.equal(check(changed),0);
});

test('both boxed level assignments reach actual PNG via full proof or local recovery with preview on and off', () => {
  for (const text of [screen,unexpected]) for (const inlineMath of [false,true]) {
    const analyzer = new NativeAnalyzer(), inputs = {...request, text:page(text), inlineMath};
    let output = analyzer.analyze(inputs,[session()]);
    for(let n=0;output.pendingRender && n<6;n++) output=analyzer.analyze(inputs,[session()]);
    assert.equal(output.state,'matched');
    assert.equal(output.skipped,0);
    assert.equal(output.formulas.length,2);
    for (const image of output.formulas) {
      const png = Buffer.from(image.png,'base64');
      assert.equal(png.readUInt32BE(16),image.width);
      assert.equal(png.readUInt32BE(20),image.height);
      assert.ok(image.width > 400 && image.height > 100);
      const rows = inputs.text.split('\r\n');
      assert.equal(rows[image.startRow]!.trim(),'\\[');
      assert.equal(rows[image.endRow]!.trim(),'\\]');
    }
    if (text === screen) assert.deepEqual(output.verifiedRanges,output.sourceRanges);
    else assert.deepEqual(output.verifiedRanges,output.formulas.map(({startRow,endRow})=>({startRow,endRow})));
    const update = analyzer.analyze({...inputs,text:inputs.text+'\r\n• Working (2s • esc to interrupt)'},[session()]);
    assert.deepEqual(update.formulas,output.formulas);
    assert.equal(update.metrics.imageMisses,0);
  }
});

test('each intact boxed formula retains its own physical rows across viewport edges and an unfamiliar earlier layout', () => {
  const lines = unexpected.split('\n');
  const starts = [lines.indexOf('\\['),lines.lastIndexOf('\\[')];
  for (const height of [5,7,13,25,46]) for (let top=0;top<lines.length;top++) {
    const text = physical(lines.slice(top,top+height).join('\n'),top?'  ':'• ');
    const context = top ? physical(lines.slice(0,top).join('\n'))+'\r\n' : '';
    const expected = starts.filter(row=>row>=top && row+6<top+height).map(row=>[row-top,row+6-top]);
    const actual = matchCodexText(text,[session()],context);
    assert.deepEqual(actual.regions.map(r=>[r.startRow,r.endRow]),expected,'top='+top+', height='+height);
  }
});

test('local proof isolates damage, never accepts copies, altered labels, roles, hidden code or ambiguous sources', () => {
  const check = (text: string, source = original) => matchCodexText(page(text),[session(source)]);
  assert.deepEqual(check(unexpected.replace('4+\\log','9+\\log')).regions.map(r=>r.tex),[level]);
  assert.deepEqual(check(unexpected.replace('基准层','其他层')).regions.map(r=>r.tex),[level]);
  for (const text of [unexpected.replace('pyramid model','other model'),unexpected.replace('Choosing','Changing'),
    unexpected.replace('reference','changed'),unexpected.replace('k_0+','k_1+'),unexpected.replaceAll('224','225')])
    assert.equal(check(text).regions.length,0);
  assert.equal(matchCodexText(page(unexpected).replace('• ','› '),[session()]).regions.length,0);
  assert.equal(matchCodexText(page(unexpected).replace('• ','• Ran tool\r\n  '),[session()]).regions.length,0);
  assert.equal(matchCodexText(page(unexpected),[session(),{...session(),id:'copy'}]).state,'ambiguous');
  const hidden = original.replace(block(level),'~~~tex\n'+block(level)+'\n~~~');
  assert.equal(check(unexpected,hidden).regions.length,0);
  const duplicate = original+'\n\n~~~text\n'+block(level)+'\n~~~';
  assert.equal(check(unexpected,duplicate).regions.length,0);
  assert.equal(check(unexpected.replace(block(level),block(level)+'\n\n'+block(level))).regions.length,0);
  assert.equal(check(unexpected.replace(block(level),block(substituted)).replace(block(substituted)+'\n\nEnd',block(level)+'\n\nEnd')).regions.length,0);
});

test('independent introductions recover later blocks after broken math or unknown renderings without coupling sections', () => {
  const later = '### A separate tensor calculation\n\nThe following matrix carries the independent second result.';
  const types = [
    ['\\[','\\]'], ['$$','$$'], ['\\begin{equation*}','\\end{equation*}'], ['\\begin{align}','\\end{align}'],
  ];
  const expressions = [String.raw`\frac{p_i(x)}{\sum_{j=1}^{n} p_j(x)}`, String.raw`\begin{bmatrix}a&-b\\b&a\end{bmatrix}`,
    String.raw`\underbrace{\sqrt{a^2+b^2}}_{\text{length}}`, String.raw`\int_{0}^{\infty}e^{-t}\,\mathrm{d}t=1`];
  for (const [open,close] of types) for (const tex of expressions) {
    const second = open+'\n'+tex+'\n'+close;
    const raw = [header,link,section,block(level),'A transformed component.',later,second,'Final sentence.'].join('\n\n');
    const shown = raw.replace(link, '〔citation〕').replace('A transformed component.','┌─ unknown ─┐\n└───────────┘');
    const pair = matchCodexText(page(shown),[session(raw)]);
    assert.equal(pair.regions.length,2);
    const one = matchCodexText(page(shown.replace('224','225')),[session(raw)]);
    assert.equal(one.regions.length,1);
    assert.ok(one.regions[0]!.tex.includes(tex));
    const end = matchCodexText(page(shown.replace(second,open+'\n'+tex)),[session(raw)]);
    assert.deepEqual(end.regions.map(r=>r.tex),[level]);
  }
});

test('persistent lookup keeps local evidence scoped and detects a conflicting independent history file',async t=>{
  const root=await mkdtemp(path.join(tmpdir(),'amt-local-display-')),home=path.join(root,'codex'),cache=path.join(root,'cache');
  await mkdir(path.join(home,'sessions'),{recursive:true});
  const index=new HistoryIndex(home,cache);
  t.after(async()=>{await index.close();await rm(root,{recursive:true,force:true});});
  const add=(id:string)=>writeFile(path.join(home,'sessions','rollout-'+id+'.jsonl'),[
    {type:'session_meta',payload:{id,cwd:session().cwd}},
    {type:'response_item',payload:{type:'message',role:'assistant',content:[{type:'output_text',text:original}]}}
  ].map(r=>JSON.stringify(r)).join('\n')+'\n');
  await add('first');await index.scan();
  const first=await index.resolve(page(unexpected));
  assert.deepEqual(first.match.regions.map(r=>r.tex),[level,substituted]);
  assert.ok(first.match.verifiedRanges!.every(r=>r.startRow>0));
  await add('second');await index.scan();
  const conflict=await index.resolve(page(unexpected));
  assert.equal(conflict.match.state,'ambiguous');assert.equal(conflict.match.regions.length,0);
});
