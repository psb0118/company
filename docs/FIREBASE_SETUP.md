# Firebase 연결 체크리스트

이 문서는 실제 Firebase 프로젝트에 연결하는 순서를 적습니다.
코드 작업과 자동 검사는 이미 끝났습니다. 아래 콘솔 작업만 하면 됩니다.

## 준비

- Google 계정
- Firebase 콘솔 접근 권한
- 10~15분

## 1. 프로젝트와 웹 앱 만들기

1. https://console.firebase.google.com 에서 **프로젝트 추가**를 누릅니다.
2. 프로젝트 이름을 정합니다. 예: `corporate-empire`.
3. Analytics는 꺼도 됩니다. 게임은 쓰지 않습니다.
4. 프로젝트 개요에서 **앱 추가 → 웹**을 누릅니다.
5. 앱 이름을 넣습니다. 예: `corporate-empire-web`.
6. 표시되는 `firebaseConfig` 값을 복사합니다.

## 2. Google 로그인 켜기

1. **Authentication → 시작하기**를 누릅니다.
2. **Sign-in method**에서 **Google**을 선택하고 사용 설정합니다.
3. 지원 이메일을 고르고 저장합니다.

## 3. 승인된 도메인 넣기

**Authentication → Settings → Authorized domains**에서 확인합니다.

- `localhost` — 로컬 시험용. 보통 기본으로 있습니다.
- `psb0118.github.io` — 라이브 사이트용. 없으면 **도메인 추가**.

이 값이 없으면 로그인 창에서 `auth/unauthorized-domain`이 납니다.

## 4. Firestore 만들기

1. **Firestore Database → 데이터베이스 만들기**를 누릅니다.
2. 위치는 서울(`asia-northeast3`)을 권합니다. 나중에 바꿀 수 없습니다.
3. 모드는 **프로덕션 모드**를 고릅니다. 테스트 모드는 쓰지 않습니다.

## 5. 보안 규칙 게시

콘솔 방법:

1. **Firestore Database → Rules**를 엽니다.
2. 저장소의 `firestore.rules` 내용을 그대로 붙여 넣습니다.
3. **게시**를 누릅니다.

CLI 방법:

```
npx firebase-tools login
npx firebase-tools use --add
npm run deploy:rules
```

`firebase.json`이 `firestore.rules`를 가리키므로 명령 하나로 게시됩니다.
프로젝트 선택은 `firebase use --add`에서 합니다.

규칙이 예전 버전이면 지분 예약(`pendingBuyerUid`)이 거부됩니다.
규칙을 바꾼 뒤에는 항상 다시 게시하세요.

## 6. 설정 값 넣기

Firebase 콘솔 → **프로젝트 설정(톱니) → 일반 → 내 앱 → 웹 앱 → SDK 설정**에서 값을 확인합니다.

`public/firebase-config.js`를 채웁니다.

```js
window.CORPORATE_EMPIRE_FIREBASE_CONFIG = {
  apiKey: '...',
  authDomain: '....firebaseapp.com',
  projectId: '...',
  storageBucket: '....appspot.com',
  messagingSenderId: '...',
  appId: '...',
};
```

그다음 아래 명령을 실행합니다.

```
npm run build:pages
npm run check:firebase
```

`build:pages`가 `public/firebase-config.js`를 `site/firebase-config.js`로 복사합니다.
두 파일을 따로 고치지 마세요. 다음 빌드에서 `site`가 덮어써집니다.

`check:firebase`가 모든 항목을 `OK`로 표시해야 합니다.

마지막으로 커밋하고 push합니다. 이 값은 공개되어도 되는 값입니다.
서비스 계정 키, 비밀번호, 토큰은 절대 넣지 마세요.

## 7. 실제 확인

브라우저 두 개를 준비합니다. 시크릿 창이나 다른 브라우저를 쓰면 계정이 섞이지 않습니다.

1. 사이트를 엽니다: https://psb0118.github.io/company/
2. 계정 A로 Google 로그인 → **클라우드 세이브**에 저장 → 새로고침 → 불러오기.
3. 계정 A로 **확장 → 글로벌 인수 시장**에서 지분을 25% 공개합니다.
4. 계정 B로 로그인 → 같은 기업을 인수합니다.
5. 계정 B에서 인수 취소를 누르고 대금이 돌아오는지 봅니다.
6. 다시 인수한 뒤 계정 A로 접속합니다. 판매 대금이 자동으로 들어와야 합니다.
7. 계정 B로 접속해 인수가 완료로 바뀌었는지 봅니다.
8. 제3의 계정 C로 같은 기업을 인수해 봅니다. 이미 팔렸거나 인수 진행 중이라 막혀야 합니다.

## 8. Windows 설치 파일 확인

1. GitHub → **Actions → Windows test and package** → 최신 성공 실행을 엽니다.
2. 아래 **Artifacts**에서 설치 파일을 내려받습니다.
3. Windows PC에서 설치하고 실행합니다.
4. SmartScreen 경고가 나오면 **추가 정보 → 실행**을 누릅니다. 코드 서명이 없어서 나오는 경고입니다.
5. 창업, 저장, 새로고침, 불러오기가 되는지 확인합니다.

## 자주 나는 오류

| 메시지 | 원인 | 해결 |
| --- | --- | --- |
| `auth/operation-not-allowed` | Google 로그인이 꺼져 있음 | Authentication에서 Google 사용 설정 |
| `auth/unauthorized-domain` | 현재 도메인이 승인 목록에 없음 | 승인된 도메인에 `psb0118.github.io` 추가 |
| `auth/popup-blocked` | 브라우저가 팝업을 막음 | 자동으로 리디렉션 로그인으로 넘어갑니다. 그래도 실패하면 팝업 허용. Electron 앱은 로그인 불가 |
| `permission-denied` | 규칙 미게시 또는 예전 규칙 | `firestore.rules` 다시 게시 |
| `failed-precondition` | Firestore를 만들지 않음 | Firestore 데이터베이스 생성 |
| `unavailable` | 네트워크 또는 에뮬레이터 미실행 | 연결 확인 |

## 자동화된 것과 남은 것

자동:

- 지분 예약과 중복 판매 차단, 취소·정산 시 예약 해제
- 거래 순서와 자동 환불, 거래 후 자동 저장
- 보안 규칙과 에뮬레이터 거래 검사 (GitHub Actions에서 매 push)
- Windows 빌드·설치 파일·스모크 테스트
- Pages 번들 검사와 배포
- 설정 누락 점검: `npm run check:firebase`

사람만 할 수 있는 것:

- Firebase 프로젝트 생성과 값 발급 (Google 계정 필요)
- Google 로그인 사용 설정, 승인 도메인 추가
- 규칙 게시 (콘솔 또는 Google 로그인)
- 두 Google 계정으로 실제 거래 확인
- Windows PC에서 설치 파일 실행과 서명 여부 결정
- 공개 서비스로 운영할지, 계정 삭제 정책을 둘지 결정
