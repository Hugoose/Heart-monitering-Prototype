import {
    initDemo, load, KEY,
    getActivePatientId, setActivePatientId,
    getPatient, getDevicesForPatient,
    createPackage, addMessage,
    nowStamp, esc, pillClass
  } from "./shared.js";
  
  initDemo();
  
  let generatedSnapshot = null;
  
  function $(id){ return document.getElementById(id); }
  
  function setPill(el, sev) {
    el.classList.remove("ok","warn","bad");
    el.classList.add("pill", pillClass(sev));
    el.textContent = sev;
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
      generatedSnapshot = null;
      renderAll();
    };
  }
  
  function lookupClinicianName(cid) {
    const clinicians = load(KEY.clinicians, []);
    return clinicians.find(c => c.id === cid)?.name || "—";
  }
  
  function renderPatientHeader() {
    const p = getPatient(getActivePatientId());
    $("patientName").textContent = p?.name || "—";
    setPill($("patientStatus"), p?.status || "Normal");
  
    const d = getDevicesForPatient(p?.id);
    $("patientMeta").textContent =
      `Assigned clinician: ${lookupClinicianName(p?.assignedClinicianId)} • Electro ${d?.electroId || "—"} • Bio ${d?.bioKitId || "—"} • Echo ${d?.echoId || "—"}`;
  }
  
  function packagesForActivePatient() {
    const pid = getActivePatientId();
    return load(KEY.packages, []).filter(pkg => pkg.patientId === pid);
  }
  
  function renderPackages() {
    const list = $("packageList");
    list.innerHTML = "";
  
    const pkgs = packagesForActivePatient();
    $("pkgCount").textContent = String(pkgs.length);
  
    if (pkgs.length === 0) {
      const empty = document.createElement("div");
      empty.className = "muted";
      empty.textContent = "No submissions yet. Send a package from the left panel.";
      list.appendChild(empty);
      return;
    }
  
    pkgs.slice(0, 10).forEach(pkg => {
      const div = document.createElement("div");
      div.className = "item";
  
      const sev = pkg.snapshot?.severity || "—";
      const pill = `<span class="pill">${esc(pkg.status || "New")}</span>`;
  
      div.innerHTML = `
        <div class="top">
          <div class="meta">${esc(pkg.createdAt)} • Routed: ${esc(pkg.assignedClinicianName || "Unassigned")}</div>
          ${pill}
        </div>
        <div class="title">Sources: ${esc((pkg.sources || []).join(", "))}</div>
        <div class="muted" style="font-size:12px; margin-top:6px">${pkg.note ? "Note: " + esc(pkg.note) : ""}</div>
      `;
  
      list.appendChild(div);
    });
  }
  
  function renderChatInto(targetId = "chatLog") {
    const pid = getActivePatientId();
    const log = document.getElementById(targetId);
    if (!log) return;
  
    log.innerHTML = "";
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
  
  function renderChat() {
    renderChatInto("chatLog");
    renderChatInto("chatLog2");
  }
  
  function buildGeneratedSnapshot() {
    return {
      electro: {
        hr: Math.floor(55 + Math.random() * 60),
        rhythm: Math.random() > 0.88 ? "AFib suspected" : (Math.random() > 0.65 ? "Irregular" : "Sinus"),
        wearDay: Math.floor(1 + Math.random() * 14),
        updatedAt: new Date().toISOString().slice(0,10)
      },
      bio: {
        panel: [
          { name: "CRP", value: 1 + Math.random()*6, unit: "mg/L", flag: Math.random() > 0.82 ? "High" : "Normal" },
          { name: "Troponin", value: 0.01 + Math.random()*0.08, unit: "ng/mL", flag: Math.random() > 0.90 ? "High" : "Normal" },
          { name: "BNP", value: 20 + Math.random()*140, unit: "pg/mL", flag: Math.random() > 0.88 ? "High" : "Normal" }
        ],
        updatedAt: new Date().toISOString().slice(0,10)
      },
      echo: {
        quality: Math.floor(40 + Math.random() * 60),
        mode: "B-Mode",
        flag: Math.random() > 0.9 ? "Abnormal motion" : "Normal",
        updatedAt: new Date().toISOString().slice(0,10)
      }
    };
  }
  
  function renderDevicesMeta() {
    const pid = getActivePatientId();
    const d = getDevicesForPatient(pid);
    $("devicesMeta").textContent =
      `Electro: ${d?.electroId || "—"} • Bio: ${d?.bioKitId || "—"} • Echo: ${d?.echoId || "—"} • Last updated: ${nowStamp()}`;
  }
  
  function renderGeneratedPreview() {
    const box = $("generatedPreview");
    box.innerHTML = "";
  
    if (!generatedSnapshot) {
      box.innerHTML = `<div class="muted">No generated data yet. Click “Generate demo device data”.</div>`;
      return;
    }
  
    const e = generatedSnapshot.electro;
    const b = generatedSnapshot.bio;
    const u = generatedSnapshot.echo;
  
    const bioFlags = (b.panel || []).map(x => `${x.name}: ${x.flag}`).join(" • ");
  
    const div = document.createElement("div");
    div.className = "item";
    div.innerHTML = `
      <div class="top">
        <div class="meta">Preview • Device snapshot</div>
        <span class="pill">Electro + Bio + Echo</span>
      </div>
      <div class="title">Electro: ${esc(e.rhythm)} • HR ${esc(e.hr)} bpm</div>
      <div class="muted" style="font-size:12px; margin-top:6px">Bio: ${esc(bioFlags)}</div>
      <div class="muted" style="font-size:12px; margin-top:6px">Echo: Quality ${esc(u.quality)}/100 • ${esc(u.flag)}</div>
    `;
    box.appendChild(div);
  }
  
  function wireSideNav() {
    const nav = $("sideNav");
    if (!nav) return;
  
    const links = [...nav.querySelectorAll("a[data-view]")];
    const views = [...document.querySelectorAll(".view[data-view]")];
  
    function show(viewName) {
      links.forEach(a => a.classList.toggle("active", a.dataset.view === viewName));
      views.forEach(v => v.style.display = (v.dataset.view === viewName ? "" : "none"));
      if (viewName === "devices") {
        renderDevicesMeta();
        renderGeneratedPreview();
      }
      if (viewName === "messages") renderChatInto("chatLog2");
    }
  
    links.forEach(a => {
      a.onclick = (e) => {
        e.preventDefault();
        show(a.dataset.view);
      };
    });
  }
  
  function sendPackageFromForm() {
    const pid = getActivePatientId();
  
    const sources = [];
    if ($("srcElectro").checked) sources.push("Electro");
    if ($("srcBio").checked) sources.push("Bio");
    if ($("srcEcho").checked) sources.push("Echo");
  
    if (sources.length === 0) {
      alert("Choose at least one source.");
      return;
    }
  
    const note = $("patientNote").value.trim();
  
    // if user generated demo snapshot, reuse it when sources are all selected,
    // otherwise create a lightweight snapshot.
    const snapshot = generatedSnapshot
      ? generatedSnapshot
      : buildGeneratedSnapshot();
  
    createPackage({ patientId: pid, sources, note, snapshot });
  
    $("patientNote").value = "";
    generatedSnapshot = null;
  
    renderAll();
  }
  
  function wire() {
    wireSideNav();
  
    $("chatForm").addEventListener("submit", (e) => {
      e.preventDefault();
      const pid = getActivePatientId();
      const text = $("chatInput").value.trim();
      if (!text) return;
      $("chatInput").value = "";
      addMessage(pid, "patient", text);
      renderChat();
    });
  
    $("chatForm2").addEventListener("submit", (e) => {
      e.preventDefault();
      const pid = getActivePatientId();
      const text = $("chatInput2").value.trim();
      if (!text) return;
      $("chatInput2").value = "";
      addMessage(pid, "patient", text);
      renderChat();
    });
  
    $("btnSendPackage").onclick = sendPackageFromForm;
  
    $("btnGenerateDemo").onclick = () => {
      generatedSnapshot = buildGeneratedSnapshot();
      renderGeneratedPreview();
    };
  
    $("btnSendGenerated").onclick = () => {
      if (!generatedSnapshot) return alert("Generate demo data first.");
      const pid = getActivePatientId();
      createPackage({
        patientId: pid,
        sources: ["Electro","Bio","Echo"],
        note: "Generated demo package",
        snapshot: generatedSnapshot
      });
      generatedSnapshot = null;
      renderAll();
    };
  }
  
  function renderAll() {
    renderPatientSelect();
    renderPatientHeader();
    renderPackages();
    renderChat();
    renderDevicesMeta();
    renderGeneratedPreview();
  }
  
  wire();
  renderAll();
  