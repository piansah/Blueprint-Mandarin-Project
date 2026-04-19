/* © 2026 Piansah — Mandarin Journey. All rights reserved. */
/* ============================================================
   PETUALANGAN-TIER.JS — Tier switching, dropdown, skip modal
   ============================================================ */

function _syncDropdownState() {
  const labelEl = document.getElementById("pet-tier-toggle-label");
  if (labelEl) labelEl.textContent = TIER_LABEL[_currentTier];

  document.querySelectorAll(".pet-tier-opt").forEach((btn) => {
    const tier = btn.dataset.tier;
    const isActive = tier === _currentTier;
    const isUnlocked = !!_tierUnlocked[tier];

    btn.classList.toggle("active", isActive);
    btn.classList.toggle("unlocked", isUnlocked);

    const check = btn.querySelector(".pet-tier-opt-check");
    if (check) check.style.opacity = isActive ? "1" : "0";

    const lockEl = btn.querySelector(".pet-tier-opt-lock");
    if (lockEl) lockEl.style.display = !isActive && !isUnlocked ? "" : "none";
  });
}

function _petToggleDropdown() {
  const header = document.getElementById("pet-tier-header");
  if (!header) return;
  const isOpen = header.classList.toggle("open");

  if (isOpen) {
    setTimeout(() => {
      document.addEventListener("click", _petDropdownOutside, {
        once: true,
        capture: true,
      });
    }, 0);
  }
}

function _petDropdownOutside(e) {
  const header = document.getElementById("pet-tier-header");
  if (header && !header.contains(e.target)) {
    header.classList.remove("open");
  }
}

function _closeDropdown() {
  const header = document.getElementById("pet-tier-header");
  if (header) header.classList.remove("open");
}

function _petSwitchTier(tier) {
  _closeDropdown();

  if (tier === _currentTier) return;

  if (!_tierUnlocked[tier]) {
    _pendingSkipTier = tier;
    const body = document.getElementById("pet-skip-body");
    if (body)
      body.textContent = `Kamu belum menyelesaikan tier sebelumnya. Jika dilanjutkan, kamu akan langsung masuk ke ${TIER_LABEL[tier]} (${TIER_HSK[tier]}). Unit di dalam tier tetap harus diselesaikan satu per satu dari awal.`;
    const modal = document.getElementById("pet-skip-modal");
    if (modal) modal.style.display = "flex";
    return;
  }

  _applyTierSwitch(tier);
}

function _petSkipCancel() {
  _pendingSkipTier = null;
  const modal = document.getElementById("pet-skip-modal");
  if (modal) modal.style.display = "none";
  _syncDropdownState();
}

async function _petSkipConfirm() {
  if (!_pendingSkipTier) return;
  await _unlockTier(_pendingSkipTier);
  _applyTierSwitch(_pendingSkipTier);
  _petSkipCancel();
}

function _applyTierSwitch(tier) {
  _currentTier = tier;
  _syncDropdownState();
  renderPetualanganPath();
}
