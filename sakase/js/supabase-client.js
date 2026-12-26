import { createClient } from "@supabase/supabase-js";

const cfg = window.KAJI_CONFIG || {};
export const configMissing =
  !cfg.SUPABASE_URL || cfg.SUPABASE_URL.includes("YOUR-PROJECT") ||
  !cfg.SUPABASE_ANON_KEY || cfg.SUPABASE_ANON_KEY.includes("YOUR-ANON-KEY");

export const supabase = createClient(
  cfg.SUPABASE_URL || "https://invalid.supabase.co",
  cfg.SUPABASE_ANON_KEY || "invalid",
  { auth: { persistSession: true, autoRefreshToken: true } }
);

/** 文字列の SHA-256 hex（PIN の照合用。PIN は誤タップ防止であり権限根拠ではない） */
export async function sha256Hex(text) {
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");
}
