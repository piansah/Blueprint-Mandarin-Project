function _petShowLoadingOverlay(unit, onDone, mode) {
  document.getElementById("pet-loading-overlay")?.remove();

  // FIX v2: reset cancel flag setiap kali overlay baru dibuat
  _petOverlayCancelled = false;

  const isUlangi = mode === "ulangi";

  const accentColor = isUlangi ? "#4c8fff" : "#e8c96d";
  const subLabel = isUlangi
    ? "Menyiapkan ulangan..."
    : "Memulai petualangan baru...";

  const mapColor = isUlangi ? "#4c8fff" : "#e8c96d";
  const pinColor = isUlangi ? "#7b61ff" : "#f0a500";
  const mapIcon = `
    <svg width="52" height="52" viewBox="0 0 24 24" fill="none">
      <style>
        @keyframes _pet_unfold   { 0%{transform:scaleX(0.4) scaleY(0.6);opacity:0} 60%{transform:scaleX(1.08) scaleY(1.04);opacity:1} 80%{transform:scaleX(0.97) scaleY(0.98)} 100%{transform:scaleX(1) scaleY(1)} }
        @keyframes _pet_pinBnc   { 0%{transform:translateY(-6px);opacity:0} 60%{transform:translateY(2px);opacity:1} 80%{transform:translateY(-1px)} 100%{transform:translateY(0)} }
        @keyframes _pet_pathDraw { from{stroke-dashoffset:40;opacity:0} to{stroke-dashoffset:0;opacity:1} }
        ._pm { animation:_pet_unfold 0.55s cubic-bezier(.34,1.4,.64,1) 0.15s both; transform-origin:12px 12px; }
        ._pp { animation:_pet_pinBnc 0.45s cubic-bezier(.34,1.56,.64,1) 0.6s both; transform-origin:17px 9px; }
        ._pl { stroke-dasharray:40; animation:_pet_pathDraw 0.6s ease 0.75s both; }
      </style>
      <g class="_pm">
        <path d="M3 6.5L9 4L15 7L21 4.5V17.5L15 20L9 17L3 19.5V6.5Z"
              fill="${mapColor}" fill-opacity="0.18" stroke="${mapColor}" stroke-width="1.6" stroke-linejoin="round"/>
        <line x1="9" y1="4" x2="9" y2="17" stroke="${mapColor}" stroke-width="1.1" stroke-dasharray="2 1.5" opacity="0.55"/>
        <line x1="15" y1="7" x2="15" y2="20" stroke="${mapColor}" stroke-width="1.1" stroke-dasharray="2 1.5" opacity="0.55"/>
      </g>
      <g class="_pl">
        <path d="M5 16 Q7 12 10 13 Q13 14 14 11 Q15 9 17 9"
              stroke="${pinColor}" stroke-width="1.6" fill="none" stroke-linecap="round" stroke-linejoin="round"/>
      </g>
      <g class="_pp">
        <circle cx="17" cy="8.5" r="2.2" fill="${pinColor}"/>
        <line x1="17" y1="10.7" x2="17" y2="13" stroke="${pinColor}" stroke-width="1.4" stroke-linecap="round"/>
      </g>
    </svg>`;

  const overlay = document.createElement("div");
  overlay.id = "pet-loading-overlay";
  // petualangan.js — _petShowLoadingOverlay
  overlay.style.cssText = `
    position:fixed; inset:0; z-index:9999;
    background:var(--bg, #121212);
    display:flex; align-items:center; justify-content:center;
    animation: _pet_fadeIn 0.18s ease both;
    `;

  overlay.innerHTML = `
    <style>
      @keyframes _pet_fadeIn   { from{opacity:0} to{opacity:1} }
      @keyframes _pet_bounceIn { 0%{transform:scale(0.4);opacity:0} 60%{transform:scale(1.15);opacity:1} 80%{transform:scale(0.95)} 100%{transform:scale(1)} }
      @keyframes _pet_fadeUp   { from{transform:translateY(14px);opacity:0} to{transform:translateY(0);opacity:1} }
      @keyframes _pet_pulse    { 0%,100%{transform:scale(0.85);opacity:0.18} 50%{transform:scale(1.2);opacity:0.06} }
      @keyframes _pet_progFill { from{width:0%} to{width:100%} }
      @keyframes _pet_dotPop   { 0%{transform:scale(0);opacity:0} 60%{transform:scale(1.4);opacity:1} 100%{transform:scale(1);opacity:1} }
      @keyframes _pet_dotPulse { 0%,100%{transform:scale(1)} 50%{transform:scale(1.3)} }

      ._pet_wrap     { display:flex; flex-direction:column; align-items:center; justify-content:center; }
      ._pet_iconWrap { position:relative; width:88px; height:88px; margin-bottom:22px; }
      ._pet_pulse    { position:absolute; inset:-12px; border-radius:50%; background:${accentColor}; animation:_pet_pulse 1.8s ease-in-out infinite; }
      ._pet_iconBg   { width:88px; height:88px; border-radius:50%; display:flex; align-items:center; justify-content:center; animation:_pet_bounceIn 0.5s cubic-bezier(.34,1.56,.64,1) 0.1s both; }
      ._pet_title    { font-size:18px; font-weight:700; color:var(--txt,#f0f0f0); margin:0 0 6px; text-align:center; animation:_pet_fadeUp 0.45s ease 0.35s both; max-width:260px; }
      ._pet_sub      { font-size:13px; color:var(--dim,#aaa); text-align:center; margin-bottom:26px; animation:_pet_fadeUp 0.45s ease 0.5s both; }
      ._pet_progWrap { width:180px; height:8px; background:var(--sur2,#2a2a2a); border-radius:99px; overflow:hidden; margin-bottom:20px; animation:_pet_fadeUp 0.45s ease 0.6s both; }
      ._pet_progFill { height:100%; width:0%; background:${accentColor}; border-radius:99px; animation:_pet_progFill 1.6s cubic-bezier(.4,0,.2,1) 0.65s forwards; }
      ._pet_dots     { display:flex; gap:10px; align-items:center; }
      ._pet_dot      { width:10px; height:10px; border-radius:50%; background:var(--sur2,#333); opacity:0; transform:scale(0); }
      ._pet_dot._pet_dotActive { background:${accentColor}; }
    </style>
    <div class="_pet_wrap">
      <div class="_pet_iconWrap">
        <div class="_pet_pulse"></div>
        <div class="_pet_iconBg">${mapIcon}</div>
      </div>
      <div class="_pet_title">${unit.icon ? unit.icon + " " : ""}${unit.title}</div>
      <div class="_pet_sub">${subLabel}</div>
      <div class="_pet_progWrap"><div class="_pet_progFill"></div></div>
      <div class="_pet_dots">
        <div class="_pet_dot" id="_petDot0"></div>
        <div class="_pet_dot" id="_petDot1"></div>
        <div class="_pet_dot" id="_petDot2"></div>
        <div class="_pet_dot" id="_petDot3"></div>
      </div>
    </div>
  `;

  document.body.appendChild(overlay);

  const dotEls = [0, 1, 2, 3].map((i) =>
    document.getElementById("_petDot" + i),
  );

  function _showDot(i, isActive) {
    const d = dotEls[i];
    if (!d) return;
    d.style.animation = "none";
    void d.offsetWidth;
    d.classList.toggle("_pet_dotActive", isActive);
    d.style.animation =
      "_pet_dotPop 0.35s cubic-bezier(.34,1.56,.64,1) forwards" +
      (isActive ? ", _pet_dotPulse 0.9s ease-in-out infinite 0.35s" : "");
  }

  setTimeout(() => _showDot(0, true), 300);
  setTimeout(() => {
    _showDot(0, false);
    _showDot(1, true);
  }, 700);
  setTimeout(() => {
    _showDot(1, false);
    _showDot(2, true);
  }, 1050);
  setTimeout(() => {
    _showDot(2, false);
    _showDot(3, true);
  }, 1350);

  setTimeout(() => {
    if (_petOverlayCancelled) return;

    // Jangan remove dulu — panggil onDone() sambil overlay masih ada
    onDone();

    // Beri waktu showScreen + render selesai, baru fade out overlay
    requestAnimationFrame(() => {
      requestAnimationFrame(() => {
        if (_petOverlayCancelled) return;
        overlay.style.animation = "_pet_fadeIn 0.2s ease reverse forwards";
        setTimeout(() => {
          if (_petOverlayCancelled) return;
          overlay.remove();
        }, 200);
      });
    });
  }, 3600);
}