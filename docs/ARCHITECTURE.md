# CORPORATE EMPIRE — 구조와 운영 문서

## 1. 실행 구조

```
Electron main process
  ├─ BrowserWindow (contextIsolation, sandbox, nodeIntegration off)
  ├─ preload: 제한된 IPC API만 노출
  └─ SQLite 저장소 (better-sqlite3, userData 폴더)

Renderer (React + TypeScript + Vite)
  ├─ src/game       순수 시뮬레이션 엔진
  ├─ src/store      Zustand 게임 상태/명령
  ├─ src/features   경영 화면 14개
  ├─ src/city       Three.js 도시
  └─ src/services   저장/불러오기 어댑터
```

게임 상태는 UI 컴포넌트 안에서 수정하지 않습니다. UI는 `store.act()`로 명령을 보내고,
엔진이 반환한 결과만 표시합니다. 이 분리는 이후 서버 권한 멀티플레이로 옮기기 위한 전제입니다.

## 2. 시뮬레이션 시간

- `GameEngine.stepDay()`가 하루를 정확히 한 번 처리합니다.
- `GameLoop`은 실제 시간을 누적해 고정 스텝으로 하루씩 소비합니다. 남은 시간은 버리지 않고 다음 프레임으로 이월합니다.
- 배속: 정지, 1x(3초/일), 2x, 3x, 5x.
- 일일 결산: 생산, 판매, 인건비, 마케팅, R&D, 유지비, 이자, 재고.
- 월간 결산(30일): 법인세, 손익계산서, 재무상태표 스냅샷, 신용등급, 주가, AI 의사결정, 거시경제.
- 연간 결산(360일): 12개월 실적 합산, 연간 결산 뉴스, 이력 저장.

## 3. 경제 계산

- 수요: 시장 규모 × 경기/소비심리/산업성장 × 제품 매력도 / (추적 기업 + 기타 사업자).
- 매력도: 품질, 브랜드, 기술, 유통, 평판, 가격 탄력성, 전략 보정.
- 생산 능력은 시설 레벨과 생산 조직 역량으로 결정되며, 원가 기준 능력을 제품 원가로 나눠 수량을 계산합니다.
- 재고는 실제 생산량과 판매량의 차이로만 변합니다. 판매하지 못한 수요는 `lostUnits`로 기록됩니다.
- 현금은 `addCash()`만 변경하며, 모든 변동은 거래 원장에 기록됩니다.
- 재무상태표의 자산 = 현금 + 재고 + 시설 장부가액, 자본 = 자산 − 부채로 항상 일치합니다.
- 세금, 이자, 배당, 대출, 신주 발행, IPO, M&A는 모두 실제 현금 이동을 동반합니다.

## 4. 저장과 복구

- 위치: `%APPDATA%\corporate-empire\db\corporate-empire.sqlite` (설치 폴더 아님).
- 슬롯: `autosave`, `slot1`~`slot3`.
- 저장 시 이전 데이터는 `backups\`에 JSON으로 보존하고 슬롯당 최근 10개를 유지합니다.
- 불러오기 전 Zod 스키마로 검증합니다. 손상된 데이터는 거부하고 백업을 사용합니다.
- `reconcileWorld()`가 이전 버전에 없는 필드를 기본값으로 채웁니다. 상위 버전 세이브는 거부합니다.
- Electron 종료 시 렌더러에 저장을 요청하고 최대 3초 기다린 뒤 종료합니다.

## 5. 보안

- `contextIsolation: true`, `nodeIntegration: false`, `sandbox: true`.
- preload는 저장/불러오기 채널만 노출합니다.
- IPC는 송신 프레임 URL과 슬롯 이름을 검사하고, 저장 문서를 Zod로 검증하며 24MB를 초과하면 거부합니다.
- DB는 메인 프로세스만 접근합니다. 렌더러는 파일 경로를 알 수 없습니다.
- 외부 링크는 https만 OS 브라우저로 열고, 새 창은 차단합니다.
- CSP로 외부 스크립트를 차단합니다.

## 6. Windows 배포

개발 실행:

```
npm install
npm run dev:electron
```

일반 빌드와 테스트:

```
npm run typecheck
npm test
npm run build
```

Windows 패키징은 Windows PC에서 실행합니다. (Linux에서 만든 실행 파일은 검증되지 않았습니다.)

```
npm run dist:win          # portable + installer
npm run dist:portable     # 무설치 실행판
npm run dist:installer    # NSIS 설치 프로그램
```

결과물은 `release/`에 생성됩니다. `electron-builder.yml`에 시작 메뉴, 바탕화면 바로가기,
설치 경로 선택, 제거 시 사용자 데이터 보존 설정이 들어 있습니다.
`better-sqlite3`는 Electron ABI로 재빌드됩니다.

## 7. 브라우저 데모 (GitHub Pages)

Electron 없이 브라우저에서 게임을 실행할 수 있습니다. 이 모드의 저장은 localStorage에 보관됩니다.

```
npm run build:pages
```

- `app.html`은 Vite 개발 서버와 Electron 빌드의 진입점입니다. (`npm run dev` 후 `/app.html` 접속, Electron은 `dist/app.html` 로드)
- 저장소 루트의 `index.html`은 GitHub Pages 진입점입니다. `npm run build:pages`가 `site/`에 번들을 만들고 루트 `index.html`을 다시 씁니다.
- Pages는 `main` 브랜치 루트에서 `index.html`과 `site/`를 그대로 제공합니다. `.nojekyll`이 Jekyll 처리를 끕니다.
- 번들을 바꾼 뒤에는 `npm run build:pages`로 `site/`와 `index.html`을 함께 갱신해야 합니다.
- CI(`.github/workflows/pages.yml`)가 `npm run build:pages`를 다시 실행하고, 커밋된 `index.html`·`site/`와 다르면 실패합니다. 오래된 번들이 배포되지 않습니다.

## 8. 멀티플레이 확장 설계 (미구현)

현재는 싱글플레이입니다. 확장 시 다음 구조를 권장합니다.

- 권한 서버: Node.js/NestJS + PostgreSQL. 로컬 SQLite를 여러 사용자가 공유하지 않습니다.
- 인증: 계정/세션 또는 OAuth. 서버가 기업 소유권과 명령 권한을 검사합니다.
- 명령 처리: 클라이언트는 `{ action, payload, tick }`만 보내고, 서버가 순서를 정해 검증·적용합니다.
- 시간: 서버 권한 틱(예: 1일 = 60초). 늦게 접속한 플레이어는 서버 스냅샷과 이벤트 로그를 받습니다.
- 거래/투자/M&A: 서버 트랜잭션으로 현금·지분·소유권을 원자적으로 처리합니다.
- 순위: 서버가 기업가치, 매출, 점유율을 집계해 리더보드를 제공합니다.
- 관측성: 명령 감사 로그, 이상 거래 탐지, 백업.

현재 `src/game`은 DOM/Electron에 의존하지 않으므로, 동일 엔진을 서버에서 실행할 수 있습니다.

## 8. SQLite 계층 테스트

`electron/saveDatabase.ts`의 `SaveDatabase`는 Electron을 import하지 않습니다.
생성자에 데이터 폴더 경로만 넘깁니다: `new SaveDatabase(dataRoot)`.
Electron 연결은 `electron/main.ts`가 `app.getPath('userData')`를 넘기는 한 곳뿐입니다.

`tests/saveDatabase.test.ts`는 임시 폴더에서 다음을 검사합니다.

- 폴더와 데이터베이스 생성
- 저장 후 읽기와 목록 메타데이터
- 덮어쓸 때 이전 세이브 백업
- 슬롯당 백업 10개 유지
- 본문이 깨졌을 때 최근 백업으로 복구
- 슬롯 삭제
- 앱을 다시 열어도 데이터 유지

실행: `npm test` (전체 테스트에 포함).

## 9. Windows CI

`.github/workflows/windows.yml`은 `windows-latest`에서 다음을 실행합니다.

1. `npm ci`
2. `npm run typecheck`
3. `npm test` (SQLite 검사 포함)
4. `npm run dist:win` (portable + NSIS 설치 프로그램)
5. `release/*.exe`가 2개 이상인지 확인
6. 패키지된 `win-unpacked\CORPORATE EMPIRE.exe`를 `--smoke-test`로 실행
7. SQLite 파일과 백업 파일이 만들어졌는지 확인
8. Playwright로 패키지 앱을 실행해 창업, 저장, 새로고침, 불러오기를 확인
9. 실행 파일을 `corporate-empire-windows-<실행 번호>` 이름으로 업로드

실행 파일이 없으면 CI가 실패합니다. `Actions` 탭의 실행 결과와 `Artifacts`에서 파일을 확인할 수 있습니다.

검증 결과: 2026-12-11 실행 #6 성공. Portable EXE와 Setup EXE를 만들고 확인했으며,
패키지된 앱을 `--smoke-test`로 실행해 SQLite 세이브와 백업 파일 생성을 확인했습니다.
`corporate-empire-windows-6` (151.8 MB) 아티팩트를 업로드했습니다.
실행 기록: https://github.com/psb0118/company/actions/runs/48714417549

## 10. 패키지 스모크 테스트

`electron/main.ts`는 `--smoke-test` 인자를 받습니다.
이 모드에서는 창을 만들지 않고 실제 패키지의 SQLite 코드를 실행합니다.

1. `CORPORATE_EMPIRE_SMOKE_DIR` 폴더를 사용자 데이터 폴더로 설정합니다.
2. 세이브를 두 번 저장해 백업을 만듭니다.
3. 세이브를 다시 읽고, 백업 파일과 SQLite 파일 크기를 확인합니다.
4. 결과를 `smoke-result.json`에 쓰고 성공은 0, 실패는 1로 종료합니다.

로컬 Windows 확인:

```powershell
$env:CORPORATE_EMPIRE_SMOKE_DIR = "$env:TEMP\corporate-empire-smoke"
& "release\win-unpacked\CORPORATE EMPIRE.exe" --smoke-test
Get-Content "$env:TEMP\corporate-empire-smoke\smoke-result.json"
```

CI는 이 검사가 실패하면 실행 파일을 업로드하지 않습니다.
스모크 테스트는 패키지 실행과 SQLite 저장을 확인합니다. 전체 화면 UI 동작은 확인하지 않습니다.

## 11. UI 저장/불러오기 스모크

`scripts/ui-smoke.mjs`는 `playwright-core`로 패키지 앱을 실행합니다.
임시 사용자 데이터 폴더를 넘기고 다음 흐름을 실제 UI로 수행합니다.

1. 창업 화면에서 기업명을 입력하고 창업합니다.
2. 대시보드에서 `저장`을 누릅니다.
3. preload의 `saves.list()`와 `saves.read('slot1')`로 IPC 저장을 확인합니다.
4. 임시 폴더의 `db\corporate-empire.sqlite` 파일을 확인합니다.
5. 페이지를 새로고침합니다.
6. `이어서 플레이`에서 방금 저장한 카드의 `불러오기`를 누릅니다.
7. 대시보드에 같은 기업명이 표시되는지 확인합니다.

실행:

```powershell
npm run smoke:ui
```

기본 대상은 `release\win-unpacked\CORPORATE EMPIRE.exe`입니다. 다른 경로는 첫 인자로 넘깁니다.

이 검사는 IPC와 렌더러의 저장·불러오기 경로를 확인합니다. 전체 화면의 모든 버튼을 검사하지는 않습니다.

## 12. 알려진 제한

- 실시간 멀티플레이 서버는 없습니다. 플레이어 간 기업 지분 거래는 Firestore 문서를 통한 비동기 방식입니다.
- Windows 실행 파일과 설치 프로그램은 CI가 Windows에서 빌드·검증합니다. UI 스모크 테스트는 창업, 저장, 새로고침, 불러오기만 확인합니다. 전체 화면의 모든 동작을 자동으로 검사하지는 않습니다.
- 3D 도시는 WebGL이 필요합니다. WebGL을 사용할 수 없으면 시설 관리는 목록 UI로 계속 동작합니다.
- 플레이어끼리의 기업 지분 거래는 Google 로그인한 두 사람과 Firestore가 필요합니다. 설정이 없으면 로컬 저장과 오프라인 M&A만 사용합니다. 실제 Google 로그인은 Firebase 콘솔에서 승인한 도메인에서만 됩니다.

## 13. Google 로그인, 클라우드 세이브, 글로벌 인수 시장 (Firebase)

게임은 Firebase 설정이 없어도 그대로 동작합니다. 값이 비어 있으면 로그인과 클라우드 메뉴가 안내 문구로 바뀌고, 로컬 저장(SQLite 또는 localStorage)과 오프라인 경쟁사 M&A는 계속 사용합니다.

### 설정

1. Firebase 콘솔에서 프로젝트를 만들고 웹 앱을 추가합니다.
2. Authentication → Sign-in method에서 **Google**을 사용 설정합니다.
3. Authentication → Settings → 승인된 도메인에 `localhost`, `psb0118.github.io`를 추가합니다.
4. Firestore Database를 만들고 저장소의 `firestore.rules`를 게시합니다.
5. `public/firebase-config.js`의 값을 채운 뒤 `npm run build:pages`를 실행합니다. 이 명령이 `site/firebase-config.js`까지 맞춥니다.
6. `npm run check:firebase`로 빠진 값을 확인합니다. 자세한 순서는 `docs/FIREBASE_SETUP.md`에 있습니다.

```
window.CORPORATE_EMPIRE_FIREBASE_CONFIG = {
  apiKey: '',
  authDomain: '',
  projectId: '',
  storageBucket: '',
  messagingSenderId: '',
  appId: '',
};
```

Firebase 웹 설정 값은 공개되어도 되는 값입니다. 보안은 Firestore 규칙으로 처리합니다. 설정은 빌드 번들이 아니라 사이트의 별도 파일에 있으므로, 값을 바꿔도 번들을 다시 만들 필요가 없고 CI에 Secrets도 필요 없습니다.

### 코드

- `public/firebase-config.js`: `window`에 설정을 넣습니다. `app.html`이 번들보다 먼저 불러옵니다.
- `src/services/firebase.ts`: `window`의 설정을 읽고, `firebaseConfigured()`로 켜짐/꺼짐을 판단합니다. SDK는 `firebaseServices()`를 처음 호출할 때만 동적으로 불러옵니다.
- `src/services/firebaseAuth.ts`: `signInWithPopup(GoogleAuthProvider)`로 로그인하고, iOS Safari에서는 처음부터 `signInWithRedirect`를 씁니다. 팝업이 막히거나 지원되지 않는 브라우저도 리디렉션으로 자동 전환합니다. 페이지로 돌아오면 `getRedirectResult`로 로그인을 마칩니다. 로그아웃, 세션 확인, 오류 코드를 한국어 메시지로 변환합니다. 로그인 버튼을 누르거나 리디렉션에서 돌아올 때만 내려받습니다.
- `src/services/authRedirect.ts`: 리디렉션 로그인 표시를 `sessionStorage`에 보관하고 iOS Safari 여부를 판별합니다. Firebase를 import하지 않아 SDK 지연 로드를 유지합니다.
- `src/store/authStore.ts`: 마지막 로그인 정보를 `localStorage`에 보관해 헤더에 바로 표시하고, 클라우드 화면을 열 때 `verify()`로 실제 세션을 확인합니다. 리디렉션 로그인에서 돌아오면 시작 시 `completeRedirect()`로 결과를 반영합니다.
- `src/services/cloudSaves.ts`: `users/{uid}/saves/{slot}` 문서에 세이브 JSON 문자열과 요약 정보를 저장합니다. 불러올 때 기존 `validateSaveDocument`로 검증하고, 문서 크기 950KB 한도를 미리 확인합니다.
- `src/features/AccountBadge.tsx`, `src/features/screens/CloudSaves.tsx`: 로그인 상태 표시와 클라우드 세이브 패널입니다. 두 패널은 `React.lazy`로 열 때 불러옵니다.

### 글로벌 인수 시장

- `empires/{uid}`: 내 기업의 공개 요약(기업명, 산업, 기업가치, 직원 수, 제품 이름, 판매 지분, 가격)입니다. 누구나 읽을 수 있고, 본인만 씁니다. 세이브 데이터는 넣지 않습니다.
- `empires/{uid}/offers/{buyerUid}`: 다른 플레이어의 지분 인수 제안입니다. 구매자가 만들고 판매자가 정산합니다. 규칙이 공개 가격과 남은 지분을 확인합니다.
- 매수자는 자기 세이브에서 대금을 내고 지분을 받습니다. 배당은 매수 시점 실적을 기준으로 10년(120개월) 동안 매달 지급됩니다.
- 제안을 만들 때 트랜잭션이 기업 문서의 `pendingBuyerUid`를 세웁니다. 대기 중인 제안이 있으면 다른 구매자는 제안을 만들 수 없으므로, 지분 하나가 여러 번 팔리지 않습니다. 취소하면 예약이 플리고, 정산하면 예약과 판매가 함께 끝납니다. 판매자가 다시 공개해도 대기 중 예약은 유지됩니다.
- 판매자가 게임을 열거나 글로벌 시장 패널을 열면 대기 중인 제안을 자동으로 정산합니다. `runTransaction`이 `pending`을 `settled`로 바꾼 경우에만 돈을 넣으므로 두 번 지급되지 않고, 게임 시작과 패널이 동시에 정산해도 안전합니다.
- 인수 순서: 구매자의 세이브에 결제와 인수 진행 기록을 먼저 쓰고, 저장이 성공한 뒤에만 Firestore 제안을 만듭니다. 저장이 실패하면 제안을 만들지 않으므로 판매자는 돈을 받지 못합니다. 제안 생성만 실패하면 인수 진행 기록이 남고, 다음 접속 때 자동으로 환불됩니다. 이 순서는 `src/game/stakePurchase.ts`에 있고 `tests/stakePurchase.test.ts`가 고정합니다. 접속 시 환불 판단은 `src/game/purchaseReconcile.ts`에 있고 `tests/purchaseReconcile.test.ts`가 검사합니다. 제안을 읽지 못한 경우에는 환불하지 않습니다.
- 구매자는 대기 중인 제안을 언제든 취소할 수 있습니다. Firestore 규칙이 `pending` 상태의 구매자 삭제만 허용하고, 취소하면 대금을 돌려받습니다. 이미 받은 배당은 환불에서 뺍니다.
- 상대방의 세이브를 직접 수정하는 서버는 없습니다. 거래는 비동기이며, 판매자가 접속하면 자동으로 완결됩니다.

### 에뮬레이터로 거래 흐름 검증

실제 Firebase 프로젝트 없이 지분 인수, 취소, 자동 환불을 실행할 수 있습니다. Java 17 이상이 필요합니다.

1. 터미널 1에서 에뮬레이터를 켭니다.

```
npx -y firebase-tools@13.35.1 emulators:start --only auth,firestore --project demo-corporate --config firebase.emulator.json
```

2. 터미널 2에서 검사를 실행합니다.

```
npm run test:emulator
```

이 검사는 Auth·Firestore 에뮬레이터에 두 사용자를 만들고 실제 거래를 실행합니다. 확인 항목은 지분 공개와 인수 제안, 판매자 접속 시 자동 정산과 중복 지급 방지, 구매자 취소 환불, 제안이 없는 인수 기록의 자동 환불, 보안 규칙의 차단입니다. `tests/emulator.test.ts`는 `FIREBASE_EMULATOR=1`이 없으면 자동으로 건너뜁니다. 그래서 `npm test`는 에뮬레이터 없이도 통과합니다.

에뮬레이터가 없는 환경에서는 같은 판단을 순수 함수 테스트로 확인합니다(`tests/stakePurchase.test.ts`, `tests/purchaseReconcile.test.ts`).

GitHub Actions의 `Emulator trade tests` 워크플로가 모든 push와 pull request에서 같은 명령을 자동으로 실행합니다. 실패하면 Actions 화면에 실패 단계가 표시됩니다.

### 배포 시 주의

- `npm run build:pages`는 `public/firebase-config.js`를 `site/`로 복사하고 `index.html`이 `./site/firebase-config.js`를 불러오게 합니다. CI 번들 검사는 값과 무관하게 통과합니다.
- Electron 앱은 `file://`에서 실행되어 Google 팝업 로그인이 제한됩니다. 로그인, 클라우드 세이브, 글로벌 시장은 브라우저(웹) 버전에서 사용하세요. 앱은 로컬 SQLite 저장을 계속 사용합니다.
