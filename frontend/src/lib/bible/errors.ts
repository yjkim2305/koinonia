import { ApiError } from '../../api/client';

/*
 * 서버가 있던 시절과 같은 모양의 오류를 던진다 — 화면은 getErrorMessage(ApiError) 로
 * 메시지를 꺼내고, 오류 대화상자는 code·status 를 함께 보여주기 때문이다.
 * 코드·상태는 백엔드 ErrorCode 와 맞춘다.
 */

export function bookNotFound(message: string): ApiError {
  return new ApiError(404, { code: 'BIBLE_BOOK_NOT_FOUND', message });
}

export function chapterNotFound(message: string): ApiError {
  return new ApiError(404, { code: 'BIBLE_CHAPTER_NOT_FOUND', message });
}

export function invalidInput(message: string): ApiError {
  return new ApiError(400, { code: 'INVALID_INPUT', message });
}

/** 정적 파일(public/bible/*.json)을 못 받았을 때. 서버 오류가 아니라 네트워크·배포 문제다. */
export function dataLoadFailed(status: number): ApiError {
  return new ApiError(status, {
    code: 'BIBLE_DATA_LOAD_FAILED',
    message: status
      ? `성경 본문을 불러오지 못했습니다. (${status})`
      : '성경 본문을 불러오지 못했습니다. 네트워크 연결을 확인해주세요.',
  });
}
