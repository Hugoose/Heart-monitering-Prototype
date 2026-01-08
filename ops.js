import {
    initDemo, load, KEY,
    getActivePatientId, setActivePatientId,
    getPatient, updatePatient,
    getDevicesForPatient, provisionDevicesForPatient,
    assignClinicianToPatient,
    esc, pillClass, auditOps
  } from "./shared.js";
  
  initDemo();
  
  let activeCaseId = null;
  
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
  
  function renderClinicianPicker() {
    const clinicians = load(KEY.clinicians, []);
    const sel = $("clinicianPick");
    sel.innerHTML = "";
    clinicians.forEach(c => {
      const opt = document.createElement("option");
      opt.value = c.id;
      opt.textContent = c.name;
      sel.appendChild(opt);
    });
  }
  
  function renderPatientSelect() {
    const patients = load(KEY.patients, []);
    const sel = $("patientSelect");
    sel.innerHTML = "";
    const active = getActivePatientId();
  
    patients.forEach(p => {
      const opt = document.createElement("option");
      opt.value = p.id;
      opt.textContent = `${p.name} • ${p.status}`;
      if (p.id === active) opt.selected = true;
      sel.appendChild(opt);
    });
  
    sel.onchange = () => {
      setActivePatientId(sel.value);
      activeCaseId = null;
      renderAll();
    };
  }
  
  function renderPatientHeader() {
    const p = getPatient(getActivePatientId());
    $("patientName").textContent = p?.name || "—";
    setPill($("patientStatus"), p?.status || "Normal");
  
    const d = getDevicesForPatient(p?.id);
    $("patientMeta").textContent =
      `Assigned: ${lookupClinicianName(p?.assignedClinicianId)} • Electro ${d?.electroId || "—"} • Bio ${d?.bioKitId || "—"} • Echo ${d?.echoId || "—"}`;
  }
  
  function triageForActivePatient() {
    const pid = getActivePatientId();
    return load(KEY.triage, []).filter(t => t.patientId === pid);
  }
  
  function renderAllCasesTable() {
    const triage = load(KEY.triage, []);
    const tbody = $("allCasesTable").querySelector("tbody");
    tbody.innerHTML = "";
    $("allCasesCount").textContent = String(triage.length);
  
    if (triage.length === 0) {
      const tr = document.createElement("tr");
      tr.innerHTML = `<td colspan="5" class="muted" style="padding:12px">No cases yet. Send a flagged package from Patient.</td>`;
      tbody.appendChild(tr);
      return;
    }
  
    triage.slice(0, 25).forEach(t => {
      const p = getPatient(t.patientId);
      const tr = document.createElement("tr");
      tr.style.cursor = "pointer";
      tr.innerHTML = `
        <td>${esc(p?.name || t.patientId)}</td>
        <td><span class="pill ${pillClass(t.severity)}">${esc(t.severity)}</span></td>
        <td>${esc(t.status || "Open")}</td>
        <td>${esc(t.slaHours)}</td>
        <td>${esc(t.assignedClinicianName || "Unassigned")}</td>
      `;
      tr.onclick = () => {
        setActivePatientId(t.patientId);
        activeCaseId = t.id;
        renderAll();
      };
      tbody.appendChild(tr);
    });
  }
  
  function renderTriage() {
    const list = $("triageList");
    list.innerHTML = "";
  
    const triage = triageForActivePatient();
    $("triageCount").textContent = String(triage.length);
  
    if (triage.length === 0) {
      const empty = document.createElement("div");
      empty.className = "muted";
      empty.textContent = "No triage cases for this patient yet.";
      list.appendChild(empty);
      return;
    }
  
    triage.forEach(c => {
      const div = document.createElement("div");
      div.className = "item";
      div.style.cursor = "pointer";
  
      div.innerHTML = `
        <div class="top">
          <div class="meta">${esc(c.createdAt)} • ${esc(c.status || "Open")}</div>
          <span class="pill ${pillClass(c.severity)}">${esc(c.severity)}</span>
        </div>
        <div class="title">${esc(c.reason)}</div>
        <div class="muted" style="font-size:12px; margin-top:6px">SLA: ${esc(c.slaHours)}h • Assigned: ${esc(c.assignedClinicianName || "Unassigned")}</div>
      `;
  
      div.onclick = () => { activeCaseId = c.id; renderCase(); };
      list.appendChild(div);
    });
  }
  
  function findActiveCase() {
    if (!activeCaseId) return null;
    return triageForActivePatient().find(c => c.id === activeCaseId) || null;
  }
  
  function renderCase() {
    const c = findActiveCase();
    const meta = $("caseMeta");
    const body = $("caseBody");
  
    if (!c) {
      meta.textContent = "Select a triage case";
      body.innerHTML = "";
      return;
    }
  
    meta.textContent = `Case • ${c.severity} • SLA ${c.slaHours}h • Status ${c.status || "Open"}`;
  
    body.innerHTML = `
      <div class="metric">
        <div class="k">Reason</div>
        <div class="v" style="font-size:14px">${esc(c.reason)}</div>
      </div>
  
      <div class="metric" style="margin-top:10px">
        <div class="k">Ops action</div>
        <div class="v" style="font-size:14px">${esc(c.opsAction || "Assign clinician, monitor sync, coordinate follow-up.")}</div>
      </div>
  
      <div class="metric" style="margin-top:10px">
        <div class="k">Assigned clinician</div>
        <div class="v" style="font-size:14px">${esc(c.assignedClinicianName || "Unassigned")}</div>
      </div>
  
      <button class="btn ghost" style="margin-top:10px" id="btnCloseCase">Close case</button>
    `;
  
    $("btnCloseCase").onclick = () => closeCase(c.id);
  }
  
  function closeCase(caseId) {
    const all = load(KEY.triage, []);
    const idx = all.findIndex(x => x.id === caseId);
    if (idx !== -1) {
      all[idx].status = "Closed";
      save(KEY.triage, all);
      auditOps(`Closed triage case ${caseId} for patient ${all[idx].patientId}`, all[idx].patientId);
    }
    renderAll();
  }
  
  function renderAudit() {
    const pid = getActivePatientId();
    const list = $("auditList");
    list.innerHTML = "";
  
    const a = load(KEY.opsAudit, []).filter(x => !x.relatedPatientId || x.relatedPatientId === pid);
  
    if (a.length === 0) {
      const empty = document.createElement("div");
      empty.className = "muted";
      empty.textContent = "No audit events yet.";
      list.appendChild(empty);
      return;
    }
  
    a.slice(0, 30).forEach(e => {
      const div = document.createElement("div");
      div.className = "item";
      div.innerHTML = `
        <div class="top">
          <div class="meta">${esc(e.t)}</div>
          <span class="pill">${esc(e.source)}</span>
        </div>
        <div class="title">${esc(e.message)}</div>
      `;
      list.appendChild(div);
    });
  }
  
  function assignClinician() {
    const pid = getActivePatientId();
    const clinicianId = $("clinicianPick").value;
  
    assignClinicianToPatient(pid, clinicianId);
    renderAll();
  }
  
  function provisionDevices() {
    const pid = getActivePatientId();
    provisionDevicesForPatient(pid);
    renderAll();
  }
  
  function escalateCase() {
    const c = findActiveCase();
    if (!c) return alert("Select a case first.");
  
    const all = load(KEY.triage, []);
    const idx = all.findIndex(x => x.id === c.id);
    if (idx !== -1) {
      all[idx].severity = "Urgent";
      all[idx].slaHours = 2;
      all[idx].status = "Open";
      all[idx].reason = `${all[idx].reason} (Escalated by Ops)`;
      save(KEY.triage, all);
  
      updatePatient(all[idx].patientId, { status: "Urgent" });
      auditOps(`Escalated triage case ${c.id} to Urgent`, all[idx].patientId);
    }
  
    renderAll();
  }
  
  function wire() {
    $("btnAssignClinician").onclick = assignClinician;
    $("btnProvision").onclick = provisionDevices;
    $("btnEscalate").onclick = escalateCase;
  }
  
  function renderAll() {
    renderClinicianPicker();
    renderPatientSelect();
    renderPatientHeader();
    renderAllCasesTable();
    renderTriage();
    renderCase();
    renderAudit();
  }
  
  wire();
  renderAll();
  