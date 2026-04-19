/* © 2026 Piansah — Mandarin Journey. All rights reserved. */
/* ============================================================
   PETUALANGAN-OVERLAY.JS — Loading overlay & unit action (mulai/ulangi)
   ============================================================ */

function _petUnitStart(unitId) {
  _hideTooltip();
  const unit = _allUnits[unitId];
  const section = _allSections[unitId];
  if (!unit || typeof window.openLesson !== "function") return;
  _petShowLoadingOverlay(
    unit,
    (resolve) => {
      window.openLesson(unitId, unit, section, resolve);
    },
    "mulai",
  );
}

function _pickLesson(unitId, lessonOrder) {
  _closeLessonPicker();

  const unit = _allUnits[unitId];
  const section = _allSections[unitId];
  if (!unit || typeof window.openLesson !== "function") return;

  const unitOverride = { ...unit, nextLessonOrder: lessonOrder };

  setTimeout(() => {
    _petShowLoadingOverlay(
      unitOverride,
      (resolve) => {
        window.openLesson(unitId, unitOverride, section, resolve);
      },
      "ulangi",
    );
  }, 320);
}

/* ══════════════════════════════════════════
   CANCEL OVERLAY — dipanggil dari lessonClose()
   Mencegah onDone() terpanggil setelah lesson di-abort
   oleh back handler spurious, sehingga openLesson tidak
   terpanggil dua kali.
══════════════════════════════════════════ */
function _petCancelLoadingOverlay() {
  _petOverlayCancelled = true;
}
window._petCancelLoadingOverlay = _petCancelLoadingOverlay;

/* ══════════════════════════════════════════
   LOADING OVERLAY — animasi sebelum masuk lesson
   mode: "mulai" (emas) | "ulangi" (biru)
══════════════════════════════════════════ */
function _petShowLoadingOverlay(unit, onDone, mode) {
  document.getElementById("pet-loading-overlay")?.remove();
  _petOverlayCancelled = false;

  const unitData = { ...unit, _loadingMode: mode };
  showScreen("lesson-screen");
  _lessonShowLoading(unitData);

  const animDone = new Promise((resolve) => setTimeout(resolve, 3200));

  let fetchResolve;
  const fetchDone = new Promise((resolve) => {
    fetchResolve = resolve;
  });

  // Jalankan openLesson paralel, passing fetchResolve sebagai callback
  onDone(fetchResolve);

  Promise.all([fetchDone, animDone]).then(() => {
    if (_petOverlayCancelled) return;

    const actionBar = document.querySelector(".lesson-action-bar");
    const progressTop = document.querySelector(".lesson-progress-top");
    if (actionBar) actionBar.style.display = "";
    if (progressTop) progressTop.style.display = "";

    // Eksekusi render yang sudah disiapkan openLesson
    lessonState._pendingRender?.();
    lessonState._pendingRender = null;
  });
}
