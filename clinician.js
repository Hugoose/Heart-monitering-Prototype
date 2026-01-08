import {
    initDemo, load, save, KEY,
    getActivePatientId, setActivePatientId,
    getActiveClinicianId, setActiveClinicianId,
    getPatient, updatePatient,
    addMessage, esc, pillClass, auditOps
  } from "./shared.js";
  
  initDemo();
  
  let activePackageId = null;
  
  function $(id){ return document.getElementById(id); }
  
  function setPill(el, sev) {
    el.classList.remove("ok","warn","bad");
    el.classList.add("pill", pillClass(sev));
    el.textContent = sev;
  }
  
  function lookupClinicianName(cid) {
    const clinicians = load(KEY.clinicians, []);
    return clinicians.find(c => c.id === cid)?.name || "—";
  }
  
  function renderClinicianSelect() {
    const clinicians = load(KEY.clinicians, []);
    const sel = $("clinicianSelect");
    sel.innerHTML = "";
    const active = getActiveClinicianId();
  
    clinicians.forEach(c => {
      const opt = document.createElement("option");
      opt.value = c.id;
      opt.textContent = c.name;
      if (c.id === active) opt.selected = true;
      sel.appendChild(opt);
    });
  
    sel.onchange = () => {
      setActiveClinicianId(sel.value);
      activePackageId = null;
      // reset patient selection to first visible patient
      const first = getPatientsForActiveClinician()[0];
      if (first?.id) setActivePatientId(first.id);
      renderAll();
    };
  
    $("clinicianName").textContent = lookupClinicianName(active);
    $("clinicianCount").textContent = String(getPatientsForActiveClinician().length);
  }
  
  function getPatientsForActiveClinician() {
    const cid = getActiveClinicianId();
    const patients = load(KEY.patients, []);
    return patients.filter(p => p.assignedClinicianId === cid);
  }
  
  function renderPatientSelect() {
    const sel = $("patientSelect");
    sel.innerHTML = "";
  
    const patients = getPatientsForActiveClinician();
    const active = getActivePatientId();
  
    if (patients.length === 0) {
      const opt = document.createElement("option");
      opt.value = "";
      opt.textContent = "No assigned patients yet";
      sel.appendChild(opt);
      sel.disabled = true;
      return;
    }
  
    sel.disabled = false;
  
    // if active patient isn't in this clinician's list, pick first
    if (!patients.some(p => p.id === active)) {
      setActivePatientId(patients[0].id);
    }
  
    const activeNow = getActivePatientId();
  
    patients.forEach(p => {
      const opt = document.createElement("option");
      opt.value = p.id;
      opt.textContent = `${p.name} • ${p.status}`;
      if (p.id === activeNow) opt.selected = true;
      sel.appendChild(opt);
    });
  
    sel.onchange = () => {
      setActivePatientId(sel.value);
      activePackageId = null;
      renderAll();
    };
  }
  
  function renderPatientHeader() {
    const p = getPatient(getActivePatientId());
    $("patientName").textContent = p?.name || "—";
    setPill($("patientStatus"), p?.status || "Normal");
  
    $("patientMeta").textContent =
      `Assigned clinician: ${lookupClinicianName(p?.assignedClinicianId)} • Patient ID: ${p?.id || "—"}`;
  }
  
  function packagesForActivePatientAndClinician() {
    const pid = getActivePatientId();
    const cid = getActiveClinicianId();
    return load(KEY.packages, []).filter(pkg => pkg.patientId === pid && pkg.assignedClinicianId === cid);
  }
  
  function renderPackages() {
    const list = $("packageList");
    list.innerHTML = "";
  
    const pkgs = packagesForActivePatientAndClinician();
    $("pkgCount").textContent = String(pkgs.length);
  
    if (pkgs.length === 0) {
      const empty = document.createElement("div");
      empty.className = "muted";
      empty.textContent = "No routed packages yet. Ops must assign clinician before items appear.";
      list.appendChild(empty);
      return;
    }
  
    pkgs.forEach(pkg => {
      const div = document.createElement("div");
      div.className = "item";
      div.style.cursor = "pointer";
  
      const sev = pkg.snapshot?.severity || "Normal";
      const pill = `<span class="pill ${pillClass(sev)}">${esc(sev)}</span>`;
  
      div.innerHTML = `
        <div class="top">
          <div class="meta">${esc(pkg.createdAt)} • ${esc(pkg.status || "New")}</div>
          ${pill}
        </div>
        <div class="title">Sources: ${esc((pkg.sources || []).join(", "))}</div>
        <div class="muted" style="font-size:12px; margin-top:6px">${pkg.note ? "Note: " + esc(pkg.note) : ""}</div>
      `;
  
      div.onclick = () => {
        activePackageId = pkg.id;
        renderActivePackage();
      };
  
      list.appendChild(div);
    });
  }
  
  function findActivePackage() {
    if (!activePackageId) return null;
    const pkgs = packagesForActivePatientAndClinician();
    return pkgs.find(p => p.id === activePackageId) || null;
  }
  
  function renderActivePackage() {
    const tab = $("reviewTab").value;
    const pkg = findActivePackage();
    const meta = $("activePkgMeta");
    const body = $("activePkgBody");
  
    if (!pkg) {
      meta.textContent = "Select a package";
      body.innerHTML = "";
      return;
    }
  
    meta.textContent = `Package • ${pkg.createdAt} • ${pkg.sources.join(", ")} • Routed: ${pkg.assignedClinicianName}`;
  
    const snap = pkg.snapshot || {};
    const inferred = snap?.electro?.rhythm?.toLowerCase?.().includes("afib") ? "Review for arrhythmia" : "Review and correlate with symptoms.";
  
    if (tab === "summary") {
      body.innerHTML = `
        <div class="metric">
          <div class="k">Clinical summary</div>
          <div class="v" style="font-size:14px">${esc(inferred)}</div>
        </div>
  
        <div class="metric" style="margin-top:10px">
          <div class="k">Patient note</div>
          <div class="v" style="font-size:14px; font-weight:900">${pkg.note ? esc(pkg.note) : "—"}</div>
        </div>
  
        <div class="canvas" style="margin-top:10px">
          <div class="label">Clinical actions (prototype)</div>
          <div style="margin-top:8px; font-weight:900">• Review data • Reply • Request retest if needed</div>
          <div class="muted" style="font-size:12px; margin-top:6px">Use quick actions on the left to request Bio/Echo.</div>
        </div>
      `;
      return;
    }
  
    if (tab === "electro") {
      const e = snap.electro;
      body.innerHTML = e ? `
        <div class="metric-grid">
          <div class="metric"><div class="k">HR</div><div class="v">${esc(e.hr)} bpm</div></div>
          <div class="metric"><div class="k">Rhythm</div><div class="v" style="font-size:16px">${esc(e.rhythm)}</div></div>
          <div class="metric"><div class="k">Wear day</div><div class="v">${esc(e.wearDay)}/14</div></div>
        </div>
        <div class="muted" style="font-size:12px; margin-top:10px">Last update: ${esc(e.updatedAt || "—")}</div>
        <div class="canvas" style="margin-top:10px">
          <div class="label">Interpretation (mock)</div>
          <div style="margin-top:6px; font-weight:900">Focus on flagged events and correlate with symptoms.</div>
        </div>
      ` : `<div class="muted">No Electro data included in this package.</div>`;
      return;
    }
  
    if (tab === "bio") {
      const b = snap.bio;
      if (!b) { body.innerHTML = `<div class="muted">No Bio data included in this package.</div>`; return; }
  
      const rows = (b.panel || []).map(r => `
        <tr><td>${esc(r.name)}</td><td>${esc(Number(r.value).toFixed(2))} ${esc(r.unit)}</td><td>${esc(r.flag)}</td></tr>
      `).join("");
  
      body.innerHTML = `
        <div class="canvas">
          <table class="table">
            <thead><tr><th>Marker</th><th>Value</th><th>Flag</th></tr></thead>
            <tbody>${rows}</tbody>
          </table>
          <div class="muted" style="font-size:12px; margin-top:8px">Last test: ${esc(b.updatedAt || "—")}</div>
        </div>
      `;
      return;
    }
  
    if (tab === "echo") {
      const e = snap.echo;
      body.innerHTML = e ? `
        <div class="metric-grid">
          <div class="metric"><div class="k">Quality</div><div class="v">${esc(e.quality)}/100</div></div>
          <div class="metric"><div class="k">Mode</div><div class="v" style="font-size:16px">${esc(e.mode)}</div></div>
          <div class="metric"><div class="k">Flag</div><div class="v" style="font-size:16px">${esc(e.flag)}</div></div>
        </div>
        <div class="canvas" style="margin-top:10px">
          <div class="muted">Ultrasound clip placeholder</div>
          <div class="muted" style="font-size:12px; margin-top:6px">Last scan: ${esc(e.updatedAt || "—")}</div>
        </div>
      ` : `<div class="muted">No Echo data included in this package.</div>`;
      return;
    }
  }
  
  function renderChat() {
    const pid = getActivePatientId();
    const log = $("chatLog");
    log.innerHTML = "";
  
    if (!pid) return;
  
    const msgs = load(KEY.messages, []).filter(m => m.threadPatientId === pid);
    msgs.forEach(m => {
      const div = document.createElement("div");
      const cls = m.from === "clinician" ? "bubble clin" : (m.from === "ops" ? "bubble ops" : "bubble you");
      div.className = cls;
      div.innerHTML = `<div class="meta">${esc(m.from)} • ${esc(m.createdAt)}</div><div>${esc(m.text)}</div>`;
      log.appendChild(div);
    });
  
    log.scrollTop = log.scrollHeight;
  }
  
  function markReviewed() {
    const pkg = findActivePackage();
    if (!pkg) return;
  
    const all = load(KEY.packages, []);
    const idx = all.findIndex(p => p.id === pkg.id);
    if (idx !== -1) {
      all[idx].status = "Reviewed";
      save(KEY.packages, all);
      auditOps(`Clinician marked package reviewed for patient ${pkg.patientId}`, pkg.patientId);
    }
  
    renderPackages();
    renderActivePackage();
  }
  
  function requestBio() {
    const pid = getActivePatientId();
    if (!pid) return;
    addMessage(pid, "clinician", "Please repeat a Bio saliva test and send the updated biomarker panel when ready.");
    auditOps(`Clinician requested repeat Bio test for patient ${pid}`, pid);
    renderChat();
  }
  
  function requestEcho() {
    const pid = getActivePatientId();
    if (!pid) return;
    addMessage(pid, "clinician", "Please upload a new Echo clip (aim for higher quality). Send once completed.");
    auditOps(`Clinician requested new Echo clip for patient ${pid}`, pid);
    renderChat();
  }
  
  function wire() {
    $("reviewTab").onchange = renderActivePackage;
  
    $("chatForm").addEventListener("submit", (e) => {
      e.preventDefault();
      const pid = getActivePatientId();
      const text = $("chatInput").value.trim();
      if (!text) return;
      $("chatInput").value = "";
      addMessage(pid, "clinician", text);
      renderChat();
    });
  
    $("btnRequestBio").onclick = requestBio;
    $("btnRequestEcho").onclick = requestEcho;
    $("btnMarkReviewed").onclick = markReviewed;
  }
  
  function renderAll() {
    renderClinicianSelect();
    renderPatientSelect();
    renderPatientHeader();
    renderPackages();
    renderActivePackage();
    renderChat();
  }
  
  wire();
  renderAll();
  