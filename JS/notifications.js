/* © 2026 Alpian — Mandarin Journey. All rights reserved. */
/* ============================================================
   NOTIFICATIONS.JS — Push Notification Manager
   ============================================================ */

const VAPID_PUBLIC_KEY = "BNEpDvclgVKmB-tXWDxfBS4WsGPTOTON7ucbJTP0i0B9yC84yZ0gOMY7KLwYZgI0_zeuZDGrxcfKCzFtopOdluI";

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
      p256dh: p256dh,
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

/* ── Request Permission & Subscribe ── */
async function requestNotifPermission() {
  if (!_notifSupported()) {
    showToast("Browser kamu tidak mendukung notifikasi.", "warn");
    return false;
  }
  if (!currentUser) {
    showToast("Login dulu untuk mengaktifkan notifikasi.", "warn");
    return false;
  }

  const perm = await Notification.requestPermission();
  if (perm !== "granted") {
    showToast("Izin notifikasi ditolak.", "warn");
    return false;
  }

  const reg = await _getSWReg();
  if (!reg) {
    showToast("Service Worker tidak tersedia.", "err");
    return false;
  }

  const sub = await _subscribePush(reg);
  if (!sub) {
    showToast("Gagal mendaftar notifikasi.", "err");
    return false;
  }

  const saved = await _saveSubscription(sub);
  if (!saved) {
    showToast("Gagal menyimpan setting notifikasi.", "err");
    return false;
  }

  showToast("Notifikasi berhasil diaktifkan! 🔔", "ok");

  // Inisialisasi default settings jika belum ada
  const existing = await loadNotifSettings();
  if (!existing) {
    await saveNotifSettings({
      srs_enabled: true,
      streak_enabled: true,
      daily_enabled: true,
      weekly_enabled: false,
      srs_hour: 8,
      streak_hour: 20,
      daily_hour: 7,
      weekly_hour: 9,
    });
  }

  return true;
}

/* ── Save Settings ── */
async function saveNotifSettings(settings) {
  if (!currentUser) return false;

  const { error } = await supa.from("notification_settings").upsert(
    {
      user_id: currentUser.id,
      ...settings,
    },
    { onConflict: "user_id" }
  );

  if (error) {
    console.error("Save notif settings error:", error);
    return false;
  }
  return true;
}

/* ── Load Settings ── */
async function loadNotifSettings() {
  if (!currentUser) return null;

  const { data, error } = await supa
    .from("notification_settings")
    .select("*")
    .eq("user_id", currentUser.id)
    .maybeSingle();

  if (error) {
    console.error("Load notif settings error:", error);
    return null;
  }
  return data;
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

/* ── Render Notif Panel ── */
async function renderNotifPanel() {
  const container = document.getElementById("notif-panel-content");
  if (!container) return;

  if (!_notifSupported()) {
    container.innerHTML = `
      <div class="notif-unsupported">
        <div style="font-size:32px;margin-bottom:10px;">😔</div>
        <div style="color:var(--dim);font-size:13px;">Browser kamu tidak mendukung push notifikasi.</div>
      </div>`;
    return;
  }

  if (!currentUser) {
    container.innerHTML = `
      <div class="notif-unsupported">
        <div style="font-size:32px;margin-bottom:10px;">🔒</div>
        <div style="color:var(--dim);font-size:13px;">Login dulu untuk mengatur notifikasi.</div>
      </div>`;
    return;
  }

  container.innerHTML = `<div style="text-align:center;padding:20px;color:var(--dim);font-size:13px;"><span class="spinner"></span> Memuat...</div>`;

  const subscribed = await _isSubscribed();
  const settings = (await loadNotifSettings()) || {
    srs_enabled: true,
    streak_enabled: true,
    daily_enabled: true,
    weekly_enabled: false,
    srs_hour: 8,
    streak_hour: 20,
    daily_hour: 7,
    weekly_hour: 9,
  };

  const permStatus = Notification.permission;
  const permLabel =
    permStatus === "granted"
      ? `<span style="color:#4ade80;">● Aktif</span>`
      : permStatus === "denied"
      ? `<span style="color:#f87171;">● Diblokir</span>`
      : `<span style="color:var(--dim);">● Belum diizinkan</span>`;

  container.innerHTML = `
    <div class="notif-panel">

      <!-- Status Row -->
      <div class="notif-status-row">
        <div>
          <div class="notif-status-label">Status Notifikasi</div>
          <div class="notif-status-val">${permLabel}</div>
        </div>
        ${
          !subscribed
            ? `<button class="notif-btn-activate" id="btn-notif-activate" onclick="requestNotifPermission().then(()=>renderNotifPanel())">
                🔔 Aktifkan
              </button>`
            : `<span style="font-size:11px;color:var(--dim);">Sudah aktif</span>`
        }
      </div>

      ${
        permStatus === "denied"
          ? `<div class="notif-denied-hint">
              Izin notifikasi diblokir di browser. Aktifkan kembali melalui pengaturan browser kamu.
            </div>`
          : ""
      }

      <!-- Settings (hanya tampil jika subscribed) -->
      ${
        subscribed
          ? `<div class="notif-settings-list" id="notif-settings-list">

          ${_notifRow({
            id: "srs",
            icon: "⏰",
            label: "Pengingat Flashcard SRS",
            desc: "Ingatkan saat ada kartu yang perlu direview hari ini",
            enabled: settings.srs_enabled,
            hour: settings.srs_hour,
          })}

          ${_notifRow({
            id: "streak",
            icon: "🔥",
            label: "Pengingat Streak",
            desc: "Jangan sampai streak putus!",
            enabled: settings.streak_enabled,
            hour: settings.streak_hour,
          })}

          ${_notifRow({
            id: "daily",
            icon: "📅",
            label: "Pengingat Belajar Harian",
            desc: "Ingatkan untuk belajar setiap hari",
            enabled: settings.daily_enabled,
            hour: settings.daily_hour,
          })}

          ${_notifRow({
            id: "weekly",
            icon: "📊",
            label: "Ringkasan Mingguan",
            desc: "Dikirim setiap Senin pagi",
            enabled: settings.weekly_enabled,
            hour: settings.weekly_hour,
          })}

          <button class="notif-btn-save" onclick="_saveNotifPanelSettings()">
            Simpan Pengaturan
          </button>

        </div>`
          : `<div style="color:var(--dim);font-size:12px;text-align:center;padding:16px 0;">
              Aktifkan notifikasi terlebih dahulu untuk mengatur jadwal pengingat.
            </div>`
      }

    </div>`;
}

/* ── Row helper ── */
function _notifRow({ id, icon, label, desc, enabled, hour }) {
  return `
    <div class="notif-row">
      <div class="notif-row-left">
        <div class="notif-row-icon">${icon}</div>
        <div class="notif-row-info">
          <div class="notif-row-label">${label}</div>
          <div class="notif-row-desc">${desc}</div>
        </div>
      </div>
      <div class="notif-row-right">
        <label class="notif-toggle">
          <input type="checkbox" id="notif-${id}-enabled" ${enabled ? "checked" : ""} onchange="_notifToggleHour('${id}', this.checked)">
          <span class="notif-toggle-slider"></span>
        </label>
      </div>
      <div class="notif-hour-row" id="notif-${id}-hour-row" style="${enabled ? "" : "display:none"}">
        <label class="notif-hour-label">Jam kirim</label>
        <div class="notif-hour-input-wrap">
          <input type="number" id="notif-${id}-hour" class="notif-hour-input"
            min="0" max="23" value="${hour}" placeholder="0–23">
          <span class="notif-hour-suffix">:00</span>
        </div>
      </div>
    </div>`;
}

/* ── Toggle jam row ── */
function _notifToggleHour(id, show) {
  const row = document.getElementById(`notif-${id}-hour-row`);
  if (row) row.style.display = show ? "" : "none";
}

/* ── Save dari panel ── */
async function _saveNotifPanelSettings() {
  const get = (id) => document.getElementById(id);
  const checked = (id) => get(id)?.checked ?? false;
  const numVal = (id, fallback) => {
    const v = parseInt(get(id)?.value ?? "");
    return isNaN(v) ? fallback : Math.min(23, Math.max(0, v));
  };

  const settings = {
    srs_enabled: checked("notif-srs-enabled"),
    streak_enabled: checked("notif-streak-enabled"),
    daily_enabled: checked("notif-daily-enabled"),
    weekly_enabled: checked("notif-weekly-enabled"),
    srs_hour: numVal("notif-srs-hour", 8),
    streak_hour: numVal("notif-streak-hour", 20),
    daily_hour: numVal("notif-daily-hour", 7),
    weekly_hour: numVal("notif-weekly-hour", 9),
  };

  const ok = await saveNotifSettings(settings);
  if (ok) {
    showToast("Pengaturan notifikasi disimpan ✓", "ok");
  } else {
    showToast("Gagal menyimpan pengaturan.", "err");
  }
}

/* ── Init (panggil setelah user login) ── */
async function initNotifications() {
  if (!_notifSupported() || !currentUser) return;
  // Sync timezone jika sudah subscribe
  const subscribed = await _isSubscribed();
  if (subscribed) {
    await supa
      .from("push_subscriptions")
      .update({ timezone: _getUserTimezone(), updated_at: new Date().toISOString() })
      .eq("user_id", currentUser.id);
  }
}
