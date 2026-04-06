/* © 2026 Alpian — Mandarin Journey. All rights reserved. */
/* ============================================================
   NOTIFICATIONS.JS — Push Notification Manager
   Fully automatic — no UI panel needed.
   Permission diminta otomatis setelah onboarding selesai.
   ============================================================ */

const VAPID_PUBLIC_KEY = "BAyy5q-KK31fQjMFfx0L_rhPlVXHdz0v-IkxiQpazdoZVPm4a0t8VelmVgwOVuwgk4t6dbUNQUVIeV1OdbSAX3k";

/* ── Default jam notifikasi (WIB atau timezone lokal user) ── */
const NOTIF_DEFAULTS = {
  srs_enabled: true,
  streak_enabled: true,
  daily_enabled: true,
  weekly_enabled: true,
  srs_hour: 12,     // 7 malam — pengingat flashcard SRS
  streak_hour: 12,  // 8 malam — jangan sampai streak putus
  daily_hour: 12,    // 9 pagi  — pengingat belajar harian
  weekly_hour: 12,   // 8 pagi Senin — ringkasan mingguan
};

/* ── Helpers ── */
function _urlBase64ToUint8Array(base64String) {
  const padding = "=".repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, "+").replace(/_/g, "/");
  const rawData = atob(base64);
  return Uint8Array.from([...rawData].map((c) => c.charCodeAt(0)));
}

function _getUserTimezone() {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || "Asia/Jakarta";
  } catch {
    return "Asia/Jakarta";
  }
}

/* ── Check Support ── */
function _notifSupported() {
  return (
    "serviceWorker" in navigator &&
    "PushManager" in window &&
    "Notification" in window
  );
}

/* ── Get SW Registration ── */
async function _getSWReg() {
  if (!("serviceWorker" in navigator)) return null;
  try {
    return await navigator.serviceWorker.ready;
  } catch {
    return null;
  }
}

/* ── Subscribe PushManager ── */
async function _subscribePush(reg) {
  try {
    const existing = await reg.pushManager.getSubscription();
    if (existing) return existing;
    return await reg.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: _urlBase64ToUint8Array(VAPID_PUBLIC_KEY),
    });
  } catch (err) {
    console.error("Push subscribe error:", err);
    return null;
  }
}

/* ── Save Subscription to Supabase ── */
async function _saveSubscription(sub) {
  if (!currentUser) return false;

  const key = sub.getKey("p256dh");
  const auth = sub.getKey("auth");
  const p256dh = btoa(String.fromCharCode(...new Uint8Array(key)));
  const authStr = btoa(String.fromCharCode(...new Uint8Array(auth)));

  const { error } = await supa.from("push_subscriptions").upsert(
    {
      user_id: currentUser.id,
      endpoint: sub.endpoint,
      p256dh,
      auth: authStr,
      timezone: _getUserTimezone(),
      updated_at: new Date().toISOString(),
    },
    { onConflict: "user_id" }
  );

  if (error) {
    console.error("Save subscription error:", error);
    return false;
  }
  return true;
}

/* ── Save Default Settings ── */
async function _saveDefaultSettings() {
  if (!currentUser) return;

  const { data } = await supa
    .from("notification_settings")
    .select("user_id")
    .eq("user_id", currentUser.id)
    .maybeSingle();

  // Jangan overwrite kalau sudah ada
  if (data) return;

  await supa.from("notification_settings").upsert(
    { user_id: currentUser.id, ...NOTIF_DEFAULTS },
    { onConflict: "user_id" }
  );
}

/* ── Check if Push Subscribed ── */
async function _isSubscribed() {
  if (!_notifSupported()) return false;
  if (Notification.permission !== "granted") return false;
  const reg = await _getSWReg();
  if (!reg) return false;
  const sub = await reg.pushManager.getSubscription();
  return !!sub;
}

/* ── Request Permission & Subscribe (dipanggil dari onboarding) ── */
async function requestNotifPermission() {
  if (!_notifSupported() || !currentUser) return false;

  // Sudah subscribe sebelumnya — skip
  if (await _isSubscribed()) return true;

  const perm = await Notification.requestPermission();
  if (perm !== "granted") return false;

  const reg = await _getSWReg();
  if (!reg) return false;

  const sub = await _subscribePush(reg);
  if (!sub) return false;

  const saved = await _saveSubscription(sub);
  if (!saved) return false;

  // Simpan default settings
  await _saveDefaultSettings();

  return true;
}

/* ── Init (dipanggil setelah user login) ── */
async function initNotifications() {
  if (!_notifSupported() || !currentUser) return;

  // Sync timezone jika sudah subscribe
  const subscribed = await _isSubscribed();
  if (subscribed) {
    await supa
      .from("push_subscriptions")
      .update({
        timezone: _getUserTimezone(),
        updated_at: new Date().toISOString(),
      })
      .eq("user_id", currentUser.id);
  }
}