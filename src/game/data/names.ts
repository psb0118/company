const FAMILY_NAMES = [
  '김',
  '이',
  '박',
  '최',
  '정',
  '강',
  '조',
  '윤',
  '장',
  '임',
  '한',
  '오',
  '서',
  '신',
  '권',
  '황',
  '안',
  '송',
  '류',
  '홍',
  '전',
  '고',
  '문',
  '손',
  '배',
  '백',
  '허',
  '유',
  '남',
  '심',
];

const GIVEN_NAMES = [
  '민준',
  '서연',
  '지호',
  '하윤',
  '도윤',
  '서윤',
  '준서',
  '지우',
  '예준',
  '수아',
  '시우',
  '지민',
  '주원',
  '하은',
  '건우',
  '유진',
  '현우',
  '다은',
  '우진',
  '채원',
  '지훈',
  '예린',
  '선우',
  '소율',
  '연우',
  '지아',
  '정우',
  '나윤',
  '승우',
  '다인',
  '태윤',
  '가은',
  '민재',
  '서아',
  '규민',
  '수빈',
  '재윤',
  '지윤',
  '도현',
  '하린',
  '시윤',
  '은서',
  '한결',
  '유나',
  '윤호',
  '소민',
  '재민',
  '지수',
  '성민',
  '혜원',
  '동현',
  '미래',
  '준영',
  '세아',
  '영재',
  '하늘',
  '정민',
  '다현',
  '인성',
  '보라',
  '경민',
  '수현',
  '상현',
  '지은',
  '태민',
  '예지',
  '진우',
  '서희',
  '경수',
  '아름',
];

const CITIES = [
  '서울',
  '부산',
  '인천',
  '대전',
  '대구',
  '광주',
  '수원',
  '성남',
  '울산',
  '창원',
  '전주',
  '청주',
  '제주',
  '춘천',
];

const PRODUCT_PREFIXES: Record<string, string[]> = {
  it: ['스마트', '퀀텀', '넥스트', '플렉스', '에어', '코어', '루멘'],
  auto: ['에코', '벨로시', '아반트', '시티', '그랜드', '모션'],
  finance: ['프라임', '에셋', '트러스트', '그로스', '세이프'],
  bio: ['바이오', '셀', '메디', '헬릭스', '젠'],
  retail: ['데일리', '프레시', '모던', '해피', '베이직'],
  energy: ['솔라', '그린', '파워', '에너', '하이드로'],
  manufacturing: ['정밀', '메탈', '인더', '파워텍', '기어'],
  construction: ['스카이', '한빛', '그랜드', '시티', '포레'],
  media: ['스튜디오', '픽처', '웨이브', '플레이', '스토리'],
  logistics: ['로지', '패스트', '글로벌', '링크', '케어'],
};

const PRODUCT_SUFFIXES: Record<string, string[]> = {
  it: ['폰', '패드', '북', '핏', '뷰', 'AI', 'OS'],
  auto: ['세단', 'SUV', '전기차', '쿠페', '밴'],
  finance: ['펀드', '카드', '보험', '리츠', 'ISA'],
  bio: ['정', '캡슐', '백신', '키트', '시럽'],
  retail: ['마켓', '스토어', '컬렉션', '박스', '클럽'],
  energy: ['배터리', '패널', '발전소', '충전', '스테이션'],
  manufacturing: ['머신', '모듈', '부품', '라인', '툴'],
  construction: ['타워', '리조트', '단지', '센터', '파크'],
  media: ['드라마', '시리즈', '게임', '앨범', '채널'],
  logistics: ['택배', '터미널', '체인', '익스프레스', '허브'],
};

export function randomPersonName(rand: () => number): string {
  const family = FAMILY_NAMES[Math.floor(rand() * FAMILY_NAMES.length)];
  const given = GIVEN_NAMES[Math.floor(rand() * GIVEN_NAMES.length)];
  return `${family}${given}`;
}

export function randomCity(rand: () => number): string {
  return CITIES[Math.floor(rand() * CITIES.length)];
}

export function randomProductName(industry: string, rand: () => number): string {
  const prefixes = PRODUCT_PREFIXES[industry] ?? PRODUCT_PREFIXES.it;
  const suffixes = PRODUCT_SUFFIXES[industry] ?? PRODUCT_SUFFIXES.it;
  const prefix = prefixes[Math.floor(rand() * prefixes.length)];
  const suffix = suffixes[Math.floor(rand() * suffixes.length)];
  const serial = Math.floor(rand() * 90 + 10);
  return `${prefix} ${suffix} ${serial}`;
}

export const COMPANY_NAME_POOL = [
  '한빛테크',
  '노바코퍼레이션',
  '그린웨이브',
  '아트로스',
  '세종산업',
  '미래로',
  '피닉스그룹',
  '대성모터스',
  '알파바이오',
  '코어에너지',
  '스카이라인',
  '블루오션',
  '오리진랩스',
  '타이탄웍스',
  '엘리트소프트',
  '한강금융',
  '비전미디어',
  '글로벌로지스',
  '동방중공업',
  '세상을바꾸는사람들',
];

export const CITIES_KR = CITIES;
export const LOGO_GLYPHS = ['🏢', '🚀', '⚡', '💠', '🧬', '🌐', '🛰', '🔷', '♾', '🌟', '🦅', '🐉'];
export const COMPANY_COLORS = ['#38bdf8', '#34d399', '#f97316', '#a78bfa', '#f472b6', '#facc15', '#2dd4bf', '#fb7185'];
