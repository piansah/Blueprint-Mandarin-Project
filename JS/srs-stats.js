/* ══════════════════════════════════════════════
   SRS STATS — query user_card_progress untuk dashboard
   Tambahkan di dashboard.js, panggil dari loadScores()
══════════════════════════════════════════════ */

async function loadSRSStats() {
  if (!currentUser) return;

  const today = _todayWIB();

  // Ambil semua progress user + total kartu sekaligus
  const [{ data: progress }, { count: totalCards }] = await Promise.all([
    supa
      .from("user_card_progress")
      .select("card_id, srs_level, next_review")
      .eq("user_id", currentUser.id),
    supa
      .from("flashcard_cards")
      .select("id", { count: "exact", head: true }),
  ]);

  const total    = totalCards ?? 0;
  const reviewed = progress ?? [];

  // Mature = sudah pernah review DAN srs_level >= 2 (hafal minimal 2x berturut)
  const matureCount = reviewed.filter((r) => r.srs_level >= 2).length;

  // Due = belum pernah review ATAU next_review <= hari ini
  const reviewedIds  = new Set(reviewed.map((r) => r.card_id));
  const reviewedDue  = reviewed.filter((r) => r.next_review <= today).length;

  // Kartu belum pernah review juga due
  const neverReviewed = total - reviewedIds.size;
  const dueCount      = reviewedDue + neverReviewed;

  // Update UI
  const elTotal  = document.getElementById("srs-total");
  const elMature = document.getElementById("srs-mature");
  const elDue    = document.getElementById("srs-due");
  const elFill   = document.getElementById("srs-bar-fill");
  const elText   = document.getElementById("srs-bar-text");
  const elPct    = document.getElementById("srs-bar-pct");
  const elBadge  = document.getElementById("srs-due-badge");
  const elBadgeN = document.getElementById("srs-due-count");

  if (elTotal)  elTotal.textContent  = total;
  if (elMature) elMature.textContent = matureCount;
  if (elDue)    elDue.textContent    = dueCount;

  const pct = total > 0 ? Math.round((matureCount / total) * 100) : 0;
  if (elFill)  elFill.style.width   = pct + "%";
  if (elText)  elText.textContent   = `${matureCount} / ${total} kartu mature`;
  if (elPct)   elPct.textContent    = pct + "%";

  // Badge "due hari ini" — tampil hanya jika ada yang due
  if (elBadge && elBadgeN) {
    if (dueCount > 0) {
      elBadgeN.textContent  = dueCount;
      elBadge.style.display = "";
    } else {
      elBadge.style.display = "none";
    }
  }
}
