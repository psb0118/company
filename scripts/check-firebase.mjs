#!/usr/bin/env node
/*
 * Firebase 연결 준비 상태를 확인합니다.
 * 값을 바꾸지 않고, 빠진 항목과 다음 할 일만 알려줍니다.
 *
 * 사용: npm run check:firebase
 */
import { existsSync, readFileSync } from 'node:fs';

const REQUIRED = ['apiKey', 'authDomain', 'projectId', 'appId'];
const EXTRA = ['storageBucket', 'messagingSenderId'];
const FIELDS = [...REQUIRED, ...EXTRA];

function readConfig(path) {
  if (!existsSync(path)) return null;
  const text = readFileSync(path, 'utf8');
  const values = {};
  for (const key of FIELDS) {
    const match = text.match(new RegExp(`\\b${key}\\s*:\\s*'([^']*)'`));
    values[key] = match ? match[1].trim() : '';
  }
  return values;
}

const publicConfig = readConfig('public/firebase-config.js');
const siteConfig = readConfig('site/firebase-config.js');
const rulesExists = existsSync('firestore.rules');
const rules = rulesExists ? readFileSync('firestore.rules', 'utf8') : '';
const deployConfigExists = existsSync('firebase.json');

let failed = false;
const line = (label, ok, detail = '') => {
  console.log(`${ok ? '  OK  ' : ' FAIL '} ${label}${detail ? ` — ${detail}` : ''}`);
};

console.log('CORPORATE EMPIRE · Firebase 연결 점검\n');

if (!publicConfig) {
  console.log(' FAIL  public/firebase-config.js 파일이 없습니다.');
  failed = true;
} else {
  const missing = REQUIRED.filter((key) => !publicConfig[key]);
  const missingExtra = EXTRA.filter((key) => !publicConfig[key]);
  if (missing.length === 0) {
    line('public 설정 필수 값 4개', true);
  } else {
    line('public 설정 필수 값', false, `빠짐: ${missing.join(', ')}`);
  }
  if (missingExtra.length > 0) {
    line('public 설정 권장 값', false, `빠짐: ${missingExtra.join(', ')} (지금은 없어도 로그인은 됩니다)`);
  }
}

const fresh = publicConfig && REQUIRED.every((key) => publicConfig[key]);
if (fresh) {
  const siteMissing = REQUIRED.filter((key) => !siteConfig || !siteConfig[key]);
  line('site 설정 필수 값 4개', siteMissing.length === 0, siteMissing.length ? `빠짐: ${siteMissing.join(', ')}` : '');
  const mismatch = FIELDS.filter((key) => (publicConfig?.[key] ?? '') !== (siteConfig?.[key] ?? ''));
  if (mismatch.length > 0) {
    line('public/site 값 일치', false, `다름: ${mismatch.join(', ')} → npm run build:pages`);
    failed = true;
  } else {
    line('public/site 값 일치', true);
  }
} else {
  console.log('  --   site 값 비교는 public 값이 채워진 뒤에 합니다.');
}

line('firestore.rules 파일', rulesExists);
line('규칙: 세이브 소유자 제한', rules.includes('match /users/{userId}/saves'));
line('규칙: 공개 기업/제안', rules.includes('match /empires/{uid}') && rules.includes('match /offers/{buyerUid}'));
line('규칙: 기본 거부', rules.includes('allow read, write: if false'));
line('firebase.json (규칙 배포 설정)', deployConfigExists);

console.log('');

if (!fresh) {
  console.log('아직 실제 Firebase 프로젝트에 연결되지 않았습니다.');
  console.log('다음 순서로 진행하세요. 자세한 내용은 docs/FIREBASE_SETUP.md에 있습니다.\n');
  console.log('  1. Firebase 콘솔에서 프로젝트와 웹 앱을 만듭니다.');
  console.log('  2. Authentication에서 Google 로그인을 켭니다.');
  console.log('  3. 승인된 도메인에 localhost와 psb0118.github.io를 넣습니다.');
  console.log('  4. Firestore를 만들고 firestore.rules를 게시합니다.');
  console.log('  5. 웹 앱 설정 값을 public/firebase-config.js에 넣습니다.');
  console.log('  6. npm run build:pages 로 site 값까지 맞춥니다.');
  console.log('  7. 이 검사를 다시 실행해 모든 항목이 OK인지 봅니다.');
  process.exitCode = failed ? 1 : 0;
} else {
  console.log('설정 값이 모두 있습니다. 남은 확인:');
  console.log('  - firestore.rules를 콘솔에 게시했는지 확인');
  console.log('  - 승인된 도메인에 psb0118.github.io가 있는지 확인');
  console.log('  - Google 계정 2개로 지분 공개 → 인수 → 자동 정산 → 취소·환불을 확인');
  if (failed) process.exitCode = 1;
}
