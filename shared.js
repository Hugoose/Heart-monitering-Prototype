export const KEY = {
    patients: "lubdub.patients",
    clinicians: "lubdub.clinicians",
    devices: "lubdub.devices",
    packages: "lubdub.packages",
    triage: "lubdub.triage",
    messages: "lubdub.messages",
    opsAudit: "lubdub.opsAudit",
    activePatientId: "lubdub.activePatientId",
    activeClinicianId: "lubdub.activeClinicianId"
  };
  
  export function load(key, fallback) {
    try {
      const raw = localStorage.getItem(key);
      if (!raw) return fallback;
      return JSON.parse(raw);
    } catch {
      return fallback;
    }
  }
  
  export function save(key, value) {
    localStorage.setItem(key, JSON.stringify(value));
  }
  
  export function uid() {
    if (crypto?.randomUUID) return crypto.randomUUID();
    return "id-" + Math.random().toString(16).slice(2) + "-" + Date.now();
  }
  
  export function nowStamp() {
    const d = new Date();
    const pad = (n) => String(n).padStart(2, "0");
    return `${pad(d.getDate())}/${pad(d.getMonth()+1)}/${d.getFullYear()}, ${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
  }
  
  export function esc(s) {
    return String(s ?? "")
      .replaceAll("&","&amp;")
      .replaceAll("<","&lt;")
      .replaceAll(">","&gt;")
      .replaceAll('"',"&quot;")
      .replaceAll("'","&#039;");
  }
  
  export function pillClass(sev) {
    const v = String(sev || "Normal").toLowerCase();
    if (v.includes("urgent") || v.includes("critical") || v.includes("bad")) return "bad";
    if (v.includes("review") || v.includes("warn")) return "warn";
    return "ok";
  }
  
  export function initDemo() {
    ensureSeeded();
  
    // ensure active ids exist
    const patients = load(KEY.patients, []);
    if (!localStorage.getItem(KEY.activePatientId) && patients[0]?.id) {
      localStorage.setItem(KEY.activePatientId, patients[0].id);
    }
  
    const clinicians = load(KEY.clinicians, []);
    if (!localStorage.getItem(KEY.activeClinicianId) && clinicians[0]?.id) {
      localStorage.setItem(KEY.activeClinicianId, clinicians[0].id);
    }
  }
  
  /**
   * Seeded data:
   * - Patients start UNASSIGNED to clinicians (Ops must assign).
   */
  function ensureSeeded() {
    const hasPatients = load(KEY.patients, null);
    const hasClinicians = load(KEY.clinicians, null);
  
    if (!hasClinicians) {
      save(KEY.clinicians, [
        { id: "c1", name: "Dr Patel" },
        { id: "c2", name: "Dr Nguyen" },
        { id: "c3", name: "Dr Smith" }
      ]);
    }
  
    if (!hasPatients) {
      save(KEY.patients, [
        { id: "p1", name: "Hugo Example", status: "Normal", assignedClinicianId: null },
        { id: "p2", name: "Sarah Example", status: "Normal", assignedClinicianId: null },
        { id: "p3", name: "Nico Example", status: "Normal", assignedClinicianId: null }
      ]);
    }
  
    if (!load(KEY.devices, null)) {
      const patients = load(KEY.patients, []);
      save(KEY.devices, patients.map(p => ({
        patientId: p.id,
        electroId: null,
        bioKitId: null,
        echoId: null
      })));
    }
  
    if (!load(KEY.packages, null)) save(KEY.packages, []);
    if (!load(KEY.triage, null)) save(KEY.triage, []);
    if (!load(KEY.messages, null)) save(KEY.messages, []);
    if (!load(KEY.opsAudit, null)) save(KEY.opsAudit, []);
  }
  
  export function getActivePatientId() {
    return localStorage.getItem(KEY.activePatientId);
  }
  
  export function setActivePatientId(pid) {
    localStorage.setItem(KEY.activePatientId, pid);
  }
  
  export function getActiveClinicianId() {
    return localStorage.getItem(KEY.activeClinicianId);
  }
  
  export function setActiveClinicianId(cid) {
    localStorage.setItem(KEY.activeClinicianId, cid);
  }
  
  export function getPatient(pid) {
    const patients = load(KEY.patients, []);
    return patients.find(p => p.id === pid) || null;
  }
  
  export function updatePatient(pid, patch) {
    const patients = load(KEY.patients, []);
    const idx = patients.findIndex(p => p.id === pid);
    if (idx === -1) return;
    patients[idx] = { ...patients[idx], ...patch };
    save(KEY.patients, patients);
  }
  
  export function addMessage(threadPatientId, from, text) {
    const all = load(KEY.messages, []);
    all.push({
      id: uid(),
      threadPatientId,
      from,
      text,
      createdAt: nowStamp()
    });
    save(KEY.messages, all);
  }
  
  export function auditOps(message, relatedPatientId = null) {
    const all = load(KEY.opsAudit, []);
    all.unshift({
      id: uid(),
      t: nowStamp(),
      source: "Ops",
      message,
      relatedPatientId
    });
    save(KEY.opsAudit, all);
  }
  
  /**
   * IMPORTANT RULE:
   * Packages are CREATED UNASSIGNED.
   * Ops assigns clinician later (both patient + triage + packages get routed).
   */
  export function createPackage({ patientId, sources, note, snapshot }) {
    const pkgs = load(KEY.packages, []);
    const pkg = {
      id: uid(),
      patientId,
      createdAt: nowStamp(),
      sources: sources || [],
      note: note || "",
      status: "New",
      snapshot: snapshot || {},
      assignedClinicianId: null,
      assignedClinicianName: "Unassigned"
    };
    pkgs.unshift(pkg);
    save(KEY.packages, pkgs);
  
    // ops acknowledgement message
    addMessage(patientId, "ops", "Package received. Our team will review and route to the appropriate clinician.");
    auditOps(`Package received from ${getPatient(patientId)?.name || patientId}: ${pkg.sources.join(", ")}`, patientId);
  
    // flagging logic (simple): if rhythm suspicious OR bio high OR echo flag abnormal => Review/Urgent
    const severity = inferSeverity(pkg.snapshot);
    if (severity !== "Normal") {
      openOrUpdateTriageFromPackage(pkg, severity);
      updatePatient(patientId, { status: severity });
    }
  
    return pkg;
  }
  
  function inferSeverity(snapshot = {}) {
    const electro = snapshot.electro;
    const bio = snapshot.bio;
    const echo = snapshot.echo;
  
    let score = 0;
  
    if (electro?.rhythm && String(electro.rhythm).toLowerCase().includes("afib")) score += 3;
    if (electro?.rhythm && String(electro.rhythm).toLowerCase().includes("irregular")) score += 2;
  
    const bioHigh = (bio?.panel || []).some(r => String(r.flag).toLowerCase() === "high");
    if (bioHigh) score += 2;
  
    if (echo?.flag && String(echo.flag).toLowerCase().includes("abnormal")) score += 2;
    if (typeof echo?.quality === "number" && echo.quality < 55) score += 1;
  
    if (score >= 5) return "Urgent";
    if (score >= 2) return "Review";
    return "Normal";
  }
  
  export function openOrUpdateTriageFromPackage(pkg, severity) {
    const triage = load(KEY.triage, []);
    // only open one active case per patient for the demo
    const existingIdx = triage.findIndex(t => t.patientId === pkg.patientId && t.status !== "Closed");
    const reason = `Incoming package flagged (mock) based on device data.`;
  
    if (existingIdx !== -1) {
      triage[existingIdx] = {
        ...triage[existingIdx],
        severity,
        status: "Open",
        slaHours: severity === "Urgent" ? 2 : 8,
        reason
      };
      save(KEY.triage, triage);
      auditOps(`Updated triage case for ${getPatient(pkg.patientId)?.name || pkg.patientId} • ${severity}`, pkg.patientId);
      return triage[existingIdx];
    }
  
    const t = {
      id: uid(),
      patientId: pkg.patientId,
      createdAt: nowStamp(),
      status: "Open",
      severity,
      slaHours: severity === "Urgent" ? 2 : 8,
      reason,
      opsAction: "Assign clinician, monitor sync, coordinate follow-up.",
      assignedClinicianId: null,
      assignedClinicianName: "Unassigned"
    };
    triage.unshift(t);
    save(KEY.triage, triage);
  
    auditOps(`Triage case opened for ${getPatient(pkg.patientId)?.name || pkg.patientId} • ${severity}`, pkg.patientId);
    return t;
  }
  
  /**
   * Ops action: assign clinician to a patient.
   * - updates patient.assignedClinicianId
   * - updates all OPEN triage cases for that patient
   * - routes all UNASSIGNED packages for that patient to the clinician
   * - sends a clinician message to the patient
   */
  export function assignClinicianToPatient(patientId, clinicianId) {
    const clinicians = load(KEY.clinicians, []);
    const pick = clinicians.find(c => c.id === clinicianId);
    if (!pick) return;
  
    updatePatient(patientId, { assignedClinicianId: pick.id });
  
    // update triage cases
    const triage = load(KEY.triage, []);
    const triageUpdated = triage.map(t => (
      t.patientId === patientId && t.status !== "Closed"
        ? { ...t, assignedClinicianId: pick.id, assignedClinicianName: pick.name }
        : t
    ));
    save(KEY.triage, triageUpdated);
  
    // route packages
    const pkgs = load(KEY.packages, []);
    const pkgsUpdated = pkgs.map(p => (
      p.patientId === patientId && (!p.assignedClinicianId || p.assignedClinicianName === "Unassigned")
        ? { ...p, assignedClinicianId: pick.id, assignedClinicianName: pick.name }
        : p
    ));
    save(KEY.packages, pkgsUpdated);
  
    auditOps(`Assigned ${pick.name} to ${getPatient(patientId)?.name || patientId}`, patientId);
    addMessage(patientId, "clinician", "Hi — I’m your assigned clinician. I’ll review your data and follow up if needed.");
  }
  
  export function provisionDevicesForPatient(patientId) {
    const devices = load(KEY.devices, []);
    const idx = devices.findIndex(d => d.patientId === patientId);
    if (idx === -1) return;
  
    devices[idx] = {
      ...devices[idx],
      electroId: devices[idx].electroId || `E-${Math.floor(Math.random()*90000+10000)}`,
      bioKitId: devices[idx].bioKitId || `B-${Math.floor(Math.random()*90000+10000)}`,
      echoId: devices[idx].echoId || `U-${Math.floor(Math.random()*90000+10000)}`
    };
    save(KEY.devices, devices);
    auditOps(`Provisioned devices (or confirmed active) for patient ${patientId}`, patientId);
  }
  
  export function getDevicesForPatient(patientId) {
    const devices = load(KEY.devices, []);
    return devices.find(d => d.patientId === patientId) || null;
  }
  