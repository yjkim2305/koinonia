export interface ApiErrorResponse {
  code: string;
  message: string;
  details?: Record<string, string>;
  timestamp?: string;
}

export class ApiError extends Error {
  readonly code: string;
  readonly status: number;
  readonly details?: Record<string, string>;

  constructor(status: number, response: ApiErrorResponse) {
    super(response.message);
    this.name = 'ApiError';
    this.code = response.code;
    this.status = status;
    this.details = response.details;
  }

  get userMessage(): string {
    if (this.details) {
      return Object.values(this.details).join(', ');
    }
    return this.message;
  }
}

/* ─────────────── Supabase 오류 → ApiError ───────────────
 * 화면은 전부 getErrorMessage(ApiError) 로 메시지를 보여준다 → 서버 시절과 같은 모양으로 바꿔 던진다.
 * DB 함수(RPC)는 message = 한국어, hint = 코드(INVITE_INVALID 등)로 예외를 낸다. */

interface PostgrestLikeError { message: string; code?: string; hint?: string | null; details?: string | null }
interface AuthLikeError { message: string; status?: number; code?: string; name?: string }

const AUTH_MESSAGES: Record<string, { code: string; message: string; status: number }> = {
  invalid_credentials: { code: 'INVALID_CREDENTIALS', message: '이름 또는 비밀번호가 올바르지 않습니다.', status: 401 },
  user_already_exists: { code: 'DUPLICATE_NAME', message: '이미 가입된 이름이에요.', status: 409 },
  email_exists: { code: 'DUPLICATE_NAME', message: '이미 가입된 이름이에요.', status: 409 },
  weak_password: { code: 'WEAK_PASSWORD', message: '비밀번호는 10자 이상이어야 해요.', status: 400 },
  over_request_rate_limit: { code: 'TOO_MANY_REQUESTS', message: '요청이 너무 많아요. 잠시 후 다시 시도해주세요.', status: 429 },
  over_email_send_rate_limit: { code: 'TOO_MANY_REQUESTS', message: '요청이 너무 많아요. 잠시 후 다시 시도해주세요.', status: 429 },
  user_banned: { code: 'ACCOUNT_LOCKED', message: '잠긴 계정이에요. 관리자에게 문의하세요.', status: 423 },
  // 가입 트리거가 거절하면 Auth 는 사유를 숨기고 이렇게만 준다(대부분 초대 코드 문제).
  unexpected_failure: { code: 'INVITE_INVALID', message: '가입하지 못했어요. 초대 링크가 아직 유효한지 확인해 주세요.', status: 400 },
};

/** supabase.rpc / from(...) 의 오류. */
export function fromPostgrestError(error: PostgrestLikeError): ApiError {
  if (error.code === 'PGRST301' || error.code === '42501' && error.hint === 'UNAUTHORIZED') {
    return new ApiError(401, { code: 'UNAUTHORIZED', message: '로그인이 필요합니다.' });
  }
  if (error.code === '42501') {
    return new ApiError(403, { code: error.hint || 'FORBIDDEN', message: error.hint ? error.message : '권한이 없어요.' });
  }
  if (error.hint && /^[A-Z_]+$/.test(error.hint)) {
    return new ApiError(400, { code: error.hint, message: error.message });
  }
  return new ApiError(500, { code: 'UNKNOWN_ERROR', message: '요청을 처리하지 못했어요. 잠시 후 다시 시도해주세요.' });
}

/** supabase.auth.* 의 오류. */
export function fromAuthError(error: AuthLikeError): ApiError {
  const known = error.code ? AUTH_MESSAGES[error.code] : undefined;
  if (known) return new ApiError(known.status, { code: known.code, message: known.message });
  if (error.status === 429) return new ApiError(429, { code: 'TOO_MANY_REQUESTS', message: AUTH_MESSAGES.over_request_rate_limit.message });
  return new ApiError(error.status ?? 500, { code: 'AUTH_ERROR', message: '로그인 처리 중 문제가 생겼어요. 잠시 후 다시 시도해주세요.' });
}

export function getErrorMessage(error: unknown): string {
  if (error instanceof ApiError) {
    return error.userMessage;
  }
  if (error instanceof Error) {
    return error.message;
  }
  return '알 수 없는 오류가 발생했습니다.';
}
