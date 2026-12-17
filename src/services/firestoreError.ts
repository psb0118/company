export function describeFirestoreError(error: unknown): string {
  const code = typeof error === 'object' && error !== null && 'code' in error ? String((error as { code: unknown }).code) : '';
  if (code === 'permission-denied') return 'Firestore 보안 규칙이 이 작업을 막았습니다. 규칙을 확인하세요.';
  if (code === 'unavailable') return '네트워크에 연결할 수 없습니다. 잠시 후 다시 시도하세요.';
  if (code === 'resource-exhausted' || code === 'invalid-argument') return '저장할 데이터가 Firestore 문서 크기 한도를 넘었습니다.';
  if (code === 'not-found') return 'Firestore 데이터베이스가 없습니다. Firebase 콘솔에서 만드세요.';
  return error instanceof Error ? error.message : '클라우드 작업에 실패했습니다.';
}
