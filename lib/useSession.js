"use client";
// 지금 로그인한 사람(세션)을 알려 줍니다. 로그인 · 로그아웃하면 저절로 바뀝니다.
//   undefined: 아직 확인하는 중 · null: 로그인하지 않음 · 그 밖: 로그인함(session.user.email 등)
import { useEffect, useState } from "react";
import { getSupabase } from "@/lib/supabase";

export function useSession() {
  const [session, setSession] = useState(undefined);
  useEffect(() => {
    const supabase = getSupabase();
    if (!supabase) {
      setSession(null);
      return;
    }
    let alive = true;
    supabase.auth.getSession().then(({ data }) => {
      if (alive) setSession(data.session ?? null);
    });
    const { data: sub } = supabase.auth.onAuthStateChange((_event, next) => setSession(next ?? null));
    return () => {
      alive = false;
      sub.subscription.unsubscribe();
    };
  }, []);
  return session;
}
