import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { t, setLanguage } from '../src/i18n.js';
test('every static Korean control, help paragraph and accessible label has an English translation',async()=>{
 const html=await readFile(new URL('../index.html',import.meta.url),'utf8');
 const labels=[...html.matchAll(/data-i18n(?:-title|-aria)?="([^"]+)"/g)].map(m=>m[1]);
 assert.ok(labels.length>30);setLanguage('en');
 for(const source of labels)assert.ok(!/[가-힣]/.test(t(source)),`Missing translation: ${source}`);
 setLanguage('ko');assert.equal(t('굵기'),'굵기');
});
test('dynamic notifications and numbered collection items translate without losing values',()=>{
 setLanguage('en');assert.equal(t('보관한 형태 {n}',{n:12}),'Saved shape 12');
 assert.equal(t('현재 {mode} 각도와 재질, 전체 형태에 맞춰 저장합니다. 점과 UI는 포함되지 않습니다.',{mode:'3D'}),'Exports your 3D angle and material, fitted to the whole shape. No points or UI.');
 for(const source of ['형태 설정값이 올바르지 않습니다.','3D 형태가 완성된 뒤 저장해주세요.','이미지 저장에 실패했습니다.','검지로 이동 · 엄지와 검지를 모아 점 찍기'])assert.ok(!/[가-힣]/.test(t(source)));
 setLanguage('ko');
});
