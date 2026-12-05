// 이 앱에서 쓸 Supabase 연결. 화면 코드에서 import { supabase } from './supabase.js' 로 가져다 쓰세요.
// 공개(publishable) 키만 씁니다. service_role·secret 키는 절대 브라우저 코드에 넣지 마세요.
import { createClient } from '@supabase/supabase-js';

// 공개(publishable) 값은 빌드 환경 변수가 없을 때 아래 기본값을 씁니다 (공개되어도 되는 값).
export const SB_URL = import.meta.env.VITE_SUPABASE_URL || 'https://wjvqavianqceeyyxonfg.supabase.co';
export const SB_KEY = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY || 'sb_publishable_i_5vzNbrtIH2pVF8BODirg_Qo57heEm';

export const supabase = createClient(
  SB_URL,
  SB_KEY,
  {
    db: { schema: 'exo_front' }, // 이 앱 스키마
    // 같은 주소(bmrgoodway.github.io)를 쓰는 다른 앱과 로그인 저장 칸이 겹치지 않게 이름을 따로 둡니다
    auth: { storageKey: 'bmr-app-exo-front-auth' },
  },
);
// 서버 함수 주소: https://wjvqavianqceeyyxonfg.supabase.co/functions/v1/exo-front-fn/hello
export const FN_URL = `${SB_URL}/functions/v1/exo-front-fn`;
