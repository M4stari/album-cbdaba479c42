"use strict";

/* Álbum privado Denilson & Jéssica — frontend estático + Supabase.
   Sem login: acesso por link secreto, papel anon (ver schema.sql). */

const CFG = window.ALBUM_CONFIG || {};
const BUCKET = CFG.BUCKET || "album-fotos";
const WEDDING = parseDate(CFG.WEDDING_DATE || "2026-11-25");
const BODAS = [
  "Beijinho", "Sorvete", "Algodão-doce", "Pipoca", "Chocolate", "Plumas",
  "Purpurina", "Pompom", "Maternidade", "Pintinhos", "Chiclete", "Papel"
];

const $ = (id) => document.getElementById(id);
const els = {
  nameA: $("nameA"), nameB: $("nameB"), days: $("daysMarried"),
  boda: $("currentBoda"), since: $("coverSince"),
  milestones: $("milestoneList"), search: $("searchInput"),
  chips: $("chapterChips"), favToggle: $("favToggle"),
  status: $("statusBox"), timeline: $("timeline"), empty: $("emptyState"),
  addBtn: $("addBtn"), addModal: $("addModal"), editModal: $("editModal"),
  toast: $("toast")
};

let supabaseClient = null;
let moments = [];           // [{...moment, photos:[{id,storage_path,url}]}]
let activeChapter = "";
let favOnly = false;
let editingId = null;
let viewerState = { photos: [], index: 0, title: "" };

/* ---------------- utilidades ---------------- */
function parseDate(s) {
  const [y, m, d] = String(s).split("-").map(Number);
  return new Date(y, (m || 1) - 1, d || 1);
}
function today() {
  const n = new Date();
  return new Date(n.getFullYear(), n.getMonth(), n.getDate());
}
function addMonths(date, n) {
  const d = new Date(date.getFullYear(), date.getMonth() + n, 1);
  const last = new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate();
  d.setDate(Math.min(date.getDate(), last));
  return d;
}
function fmtDate(d) {
  return d.toLocaleDateString("pt-BR", { day: "numeric", month: "long", year: "numeric" });
}
function esc(s) {
  return String(s ?? "").replace(/[&<>"']/g, (c) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
  }[c]));
}
function toast(msg) {
  els.toast.textContent = msg;
  els.toast.hidden = false;
  clearTimeout(toast._t);
  toast._t = setTimeout(() => { els.toast.hidden = true; }, 3400);
}
function showStatus(html) {
  els.status.innerHTML = html;
  els.status.hidden = false;
}
function hideStatus() { els.status.hidden = true; }

function configReady() {
  return CFG.SUPABASE_URL && CFG.SUPABASE_ANON_KEY &&
    !CFG.SUPABASE_URL.includes("SEU-PROJETO") &&
    !CFG.SUPABASE_ANON_KEY.includes("SUA_ANON_KEY");
}
function albumKey() {
  try { return localStorage.getItem("album-key") || ""; } catch { return ""; }
}
function client() {
  if (!configReady()) return null;
  if (!supabaseClient) {
    supabaseClient = window.supabase.createClient(CFG.SUPABASE_URL, CFG.SUPABASE_ANON_KEY, {
      global: { headers: { "x-album-key": albumKey() } }
    });
  }
  return supabaseClient;
}
async function tryEnter(pass) {
  const test = window.supabase.createClient(CFG.SUPABASE_URL, CFG.SUPABASE_ANON_KEY, {
    global: { headers: { "x-album-key": pass } }
  });
  const { data, error } = await test.from("album_moments").select("id").limit(1);
  if (error || !data || !data.length) return false;
  try { localStorage.setItem("album-key", pass); } catch {}
  supabaseClient = null;
  return true;
}
async function gate() {
  const saved = albumKey();
  if (saved && await tryEnter(saved)) {
    $("gate").hidden = true;
    loadAlbum();
    return;
  }
  const submit = async () => {
    const pass = $("gatePass").value.trim();
    if (!pass) return;
    $("gateBtn").disabled = true;
    $("gateErro").textContent = "";
    const ok = await tryEnter(pass).catch(() => false);
    $("gateBtn").disabled = false;
    if (ok) { $("gate").hidden = true; loadAlbum(); }
    else $("gateErro").textContent = "Senha errada. Tenta de novo.";
  };
  $("gateBtn").addEventListener("click", submit);
  $("gatePass").addEventListener("keydown", (e) => { if (e.key === "Enter") submit(); });
}
function friendlyError(err) {
  const m = String(err?.message || err || "");
  if (/failed to fetch|network/i.test(m)) return "Sem conexão com o servidor do álbum. Confira a internet e tente de novo.";
  if (/row-level security|permission|policy/i.test(m)) return "O servidor recusou a gravação. Confira se o schema.sql foi rodado no Supabase.";
  if (/bucket not found/i.test(m)) return "O bucket de fotos não foi encontrado. Confira o passo do bucket no README.";
  return "Algo não deu certo: " + m;
}

/* ---------------- capa e marcos ---------------- */
function fullMonths(from, to) {
  let n = (to.getFullYear() - from.getFullYear()) * 12 + (to.getMonth() - from.getMonth());
  if (to.getDate() < from.getDate()) n -= 1;
  return n;
}
function renderCover() {
  els.nameA.textContent = CFG.NAME_A || "Denilson";
  els.nameB.textContent = CFG.NAME_B || "Jéssica";
  const days = Math.max(0, Math.round((today() - WEDDING) / 86400000));
  els.days.textContent = days.toLocaleString("pt-BR");
  const months = fullMonths(WEDDING, today());
  if (months >= 1 && months <= 12) {
    els.boda.textContent = "Bodas de " + BODAS[months - 1];
  } else if (months > 12) {
    const years = Math.floor(months / 12);
    els.boda.textContent = years + (years === 1 ? " ano de casados" : " anos de casados");
  } else {
    els.boda.textContent = "Rumo às Bodas de Beijinho";
  }
  els.since.textContent = "Casados desde " + fmtDate(WEDDING) + " · aniversário de namoro em 26 de dezembro";
}
function renderMilestones() {
  const now = today();
  const items = [];
  for (let m = 1; m <= 12; m++) {
    const date = addMonths(WEDDING, m);
    items.push({
      date,
      name: "Bodas de " + BODAS[m - 1],
      sub: m === 12 ? "1 ano de casados" : m + (m === 1 ? " mês de casados" : " meses de casados"),
      done: date <= now
    });
  }
  // Aniversário de namoro (26/12): o próximo, e o de hoje/ontem se for o caso.
  const [dm, dd] = String(CFG.DATING_DAY_MONTH || "12-26").split("-").map(Number);
  let dating = new Date(now.getFullYear(), dm - 1, dd);
  if (dating < now) dating = new Date(now.getFullYear() + 1, dm - 1, dd);
  items.push({ date: dating, name: "Aniversário de namoro", sub: "O dia em que tudo começou", done: false });

  items.sort((a, b) => a.date - b.date);
  const past = items.filter((i) => i.done).slice(-1);
  const next = items.filter((i) => !i.done).slice(0, 5);
  els.milestones.innerHTML = [...past, ...next].map((i) => `
    <li class="${i.done ? "done" : ""}">
      <span><span class="m-name">${esc(i.name)}</span>
      <span class="m-sub">${esc(i.sub)}${i.done ? " · celebrado" : ""}</span></span>
      <span class="m-date">${esc(fmtDate(i.date))}</span>
    </li>`).join("");
}

/* ---------------- dados ---------------- */
async function loadAlbum() {
  const sb = client();
  if (!sb) {
    showStatus("O álbum ainda não foi ligado ao servidor. Preencha <strong>config.js</strong> com a URL e a anon key do Supabase (passo a passo no README).");
    moments = [];
    render();
    return;
  }
  hideStatus();
  els.empty.hidden = false;
  els.empty.textContent = "Abrindo o álbum…";
  try {
    const { data: ms, error: e1 } = await sb.from("album_moments")
      .select("*").order("date", { ascending: true })
      .order("sort_order", { ascending: true }).order("created_at", { ascending: true });
    if (e1) throw e1;
    const { data: ps, error: e2 } = await sb.from("album_photos")
      .select("*").order("sort_order", { ascending: true }).order("created_at", { ascending: true });
    if (e2) throw e2;

    const byMoment = new Map();
    for (const p of ps || []) {
      if (!byMoment.has(p.moment_id)) byMoment.set(p.moment_id, []);
      byMoment.get(p.moment_id).push(p);
    }
    moments = (ms || []).map((m) => ({ ...m, photos: byMoment.get(m.id) || [] }));

    const paths = (ps || []).map((p) => p.storage_path);
    if (paths.length) {
      const { data: signed, error: e3 } = await sb.storage.from(BUCKET)
        .createSignedUrls(paths, 60 * 60);
      if (e3) throw e3;
      const urlByPath = new Map((signed || []).map((s) => [s.path, s.signedUrl]));
      for (const m of moments) for (const p of m.photos) p.url = urlByPath.get(p.storage_path) || "";
    }
    // Foto da tela principal: a segunda foto do dia do casamento
    // (os dois sorrindo, ela sentada segurando o buquê).
    const wedding = moments.find((m) => m.title === "O dia do nosso casamento");
    const cover = wedding?.photos?.[1] || wedding?.photos?.[0];
    const coverImg = $("coverPhoto");
    if (coverImg && cover?.url) { coverImg.src = cover.url; coverImg.hidden = false; }
    render();
  } catch (err) {
    moments = [];
    render();
    showStatus(esc(friendlyError(err)) + ' <button type="button" id="retryBtn">Tentar de novo</button>');
    $("retryBtn")?.addEventListener("click", loadAlbum);
  }
}

/* ---------------- render ---------------- */
function chapters() {
  return [...new Set(moments.map((m) => m.chapter).filter(Boolean))];
}
function renderChips() {
  const all = ["", ...chapters()];
  els.chips.innerHTML = all.map((c) => `
    <button type="button" class="chip" data-chapter="${esc(c)}"
      aria-pressed="${activeChapter === c}">${c ? esc(c) : "Tudo"}</button>`).join("");
  els.chips.querySelectorAll("[data-chapter]").forEach((b) =>
    b.addEventListener("click", () => { activeChapter = b.dataset.chapter; render(); }));
  $("chapterList").innerHTML = chapters().map((c) => `<option value="${esc(c)}">`).join("");
}
function visibleMoments() {
  const q = els.search.value.trim().toLowerCase();
  return moments.filter((m) => {
    if (activeChapter && m.chapter !== activeChapter) return false;
    if (favOnly && !m.favorite) return false;
    if (!q) return true;
    return (m.title + " " + m.chapter + " " + m.note).toLowerCase().includes(q);
  });
}
function render() {
  renderChips();
  const list = visibleMoments();
  if (!list.length) {
    els.timeline.innerHTML = "";
    els.empty.hidden = false;
    els.empty.textContent = moments.length
      ? "Nada por aqui com esse filtro. Tenta outra palavra ou limpa a busca."
      : "O álbum ainda está vazio. Toque em “Adicionar momento” para guardar a primeira lembrança.";
    return;
  }
  els.empty.hidden = true;

  let html = "";
  let currentMonth = "";
  for (const m of list) {
    const d = parseDate(m.date);
    const monthKey = d.getFullYear() + "-" + d.getMonth();
    if (monthKey !== currentMonth) {
      currentMonth = monthKey;
      const label = d.toLocaleDateString("pt-BR", { month: "long", year: "numeric" });
      html += `<h2 class="month-head">${esc(label.charAt(0).toUpperCase() + label.slice(1))}</h2>`;
    }
    const photos = m.photos.map((p, i) => `
      <button type="button" class="${i === 0 && m.photos.length > 2 ? "wide" : ""}"
        data-view="${m.id}" data-index="${i}" aria-label="Abrir foto ${i + 1} de ${esc(m.title)}">
        <img loading="lazy" src="${esc(p.url || "")}" alt="${esc(m.title)}">
      </button>`).join("");
    html += `
    <article class="moment">
      <div class="moment-head">
        <div style="flex:1">
          <h3 class="moment-title">${esc(m.title)}</h3>
          ${m.chapter ? `<span class="moment-chapter">${esc(m.chapter)}</span>` : ""}
        </div>
        <button type="button" class="icon-btn fav" data-fav="${m.id}"
          aria-pressed="${!!m.favorite}" aria-label="Favoritar ${esc(m.title)}">${m.favorite ? "♥" : "♡"}</button>
        <button type="button" class="icon-btn" data-edit="${m.id}" aria-label="Editar ${esc(m.title)}">✎</button>
      </div>
      ${m.note ? `<p class="moment-note">${esc(m.note)}</p>` : ""}
      ${photos ? `<div class="photos">${photos}</div>` : ""}
    </article>`;
  }
  els.timeline.innerHTML = html;

  els.timeline.querySelectorAll("[data-fav]").forEach((b) =>
    b.addEventListener("click", () => toggleFavorite(b.dataset.fav)));
  els.timeline.querySelectorAll("[data-edit]").forEach((b) =>
    b.addEventListener("click", () => openEdit(b.dataset.edit)));
  els.timeline.querySelectorAll("[data-view]").forEach((b) =>
    b.addEventListener("click", () => openViewer(b.dataset.view, Number(b.dataset.index))));
}

async function toggleFavorite(id) {
  const m = moments.find((x) => x.id === id);
  const sb = client();
  if (!m || !sb) return;
  const next = !m.favorite;
  m.favorite = next;
  render();
  const { error } = await sb.from("album_moments").update({ favorite: next }).eq("id", id);
  if (error) {
    m.favorite = !next;
    render();
    toast(friendlyError(error));
  }
}

/* ---------------- compressão + upload ---------------- */
async function compressImage(file) {
  const MAX = 1280;
  let bitmap;
  try {
    bitmap = await createImageBitmap(file);
  } catch {
    bitmap = await new Promise((resolve, reject) => {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = reject;
      img.src = URL.createObjectURL(file);
    });
  }
  const w = bitmap.width, h = bitmap.height;
  const scale = Math.min(1, MAX / Math.max(w, h));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(w * scale);
  canvas.height = Math.round(h * scale);
  const ctx = canvas.getContext("2d");
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  if (bitmap.close) bitmap.close();
  return new Promise((resolve, reject) =>
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("Não consegui preparar a foto."))),
      "image/jpeg", 0.8));
}

async function uploadPhotos(momentId, files, startOrder) {
  const sb = client();
  const rows = [];
  for (let i = 0; i < files.length; i++) {
    const blob = await compressImage(files[i]);
    const path = momentId + "/" + crypto.randomUUID() + ".jpg";
    const { error } = await sb.storage.from(BUCKET)
      .upload(path, blob, { contentType: "image/jpeg", upsert: false });
    if (error) throw error;
    rows.push({ moment_id: momentId, storage_path: path, sort_order: startOrder + i });
  }
  if (rows.length) {
    const { error } = await sb.from("album_photos").insert(rows);
    if (error) throw error;
  }
}

/* ---------------- adicionar ---------------- */
let addMode = "new";
function setAddMode(mode) {
  addMode = mode;
  $("tabNew").setAttribute("aria-selected", mode === "new");
  $("tabExisting").setAttribute("aria-selected", mode === "existing");
  $("newFields").hidden = mode !== "new";
  $("existingFields").hidden = mode !== "existing";
  if (mode === "existing") refreshExistingSelect();
}
function refreshExistingSelect() {
  const sel = $("existingSelect");
  const recent = [...moments].reverse();
  sel.innerHTML = recent.length
    ? recent.map((m) => `<option value="${m.id}">${esc(m.title)}</option>`).join("")
    : `<option value="">Nenhum álbum ainda — crie um novo momento</option>`;
  updateExistingHint();
}
function updateExistingHint() {
  const m = moments.find((x) => x.id === $("existingSelect").value);
  $("existingHint").textContent = m
    ? `Esse álbum já tem ${m.photos.length} foto${m.photos.length === 1 ? "" : "s"}${m.chapter ? " · capítulo " + m.chapter : ""}. As novas entram no fim dele.`
    : "";
}
function openAdd() {
  if (!client()) {
    toast("Primeiro preencha o config.js com os dados do Supabase.");
    return;
  }
  $("addForm").reset();
  $("previews").innerHTML = "";
  $("addError").hidden = true;
  $("newDate").value = today().toISOString().slice(0, 10);
  setAddMode(moments.length ? addMode : "new");
  els.addModal.hidden = false;
}
function closeModals() {
  els.addModal.hidden = true;
  els.editModal.hidden = true;
}

$("photoInput").addEventListener("change", (e) => {
  const files = [...e.target.files].slice(0, 6);
  if (e.target.files.length > 6) toast("São até 6 fotos por vez. Peguei as 6 primeiras.");
  $("previews").innerHTML = files.map((f) =>
    `<img src="${URL.createObjectURL(f)}" alt="">`).join("");
  $("filePickLabel").textContent = files.length
    ? files.length + (files.length === 1 ? " foto escolhida" : " fotos escolhidas") + " — tocar para trocar"
    : "Escolher fotos (até 6 por vez)";
});

$("addForm").addEventListener("submit", async (e) => {
  e.preventDefault();
  const sb = client();
  const errBox = $("addError");
  const btn = $("addSubmit");
  const files = [...$("photoInput").files].slice(0, 6);
  errBox.hidden = true;

  const fail = (msg) => { errBox.textContent = msg; errBox.hidden = false; };

  if (addMode === "new") {
    if (!$("newTitle").value.trim()) return fail("Dá um título para esse momento.");
    if (!$("newDate").value) return fail("Escolhe a data desse momento.");
  } else if (!$("existingSelect").value) {
    return fail("Escolha em qual álbum as fotos vão entrar.");
  }
  if (!files.length && addMode === "existing" && !$("existingNote").value.trim()) {
    return fail("Escolha pelo menos uma foto, ou escreva uma lembrança.");
  }

  btn.disabled = true;
  btn.textContent = files.length ? "Guardando as fotos…" : "Guardando…";
  try {
    if (addMode === "new") {
      const { data, error } = await sb.from("album_moments").insert({
        title: $("newTitle").value.trim(),
        date: $("newDate").value,
        chapter: $("newChapter").value.trim(),
        note: $("newNote").value.trim(),
        favorite: $("newFavorite").checked,
        sort_order: moments.length
      }).select().single();
      if (error) throw error;
      if (files.length) await uploadPhotos(data.id, files, 0);
    } else {
      const m = moments.find((x) => x.id === $("existingSelect").value);
      if (files.length) await uploadPhotos(m.id, files, m.photos.length);
      const extra = $("existingNote").value.trim();
      if (extra) {
        const note = m.note ? m.note + "\n\n" + extra : extra;
        const { error } = await sb.from("album_moments").update({ note }).eq("id", m.id);
        if (error) throw error;
      }
    }
    closeModals();
    toast("Guardado no álbum ♥");
    await loadAlbum();
  } catch (err) {
    fail(friendlyError(err));
  } finally {
    btn.disabled = false;
    btn.textContent = "Guardar no álbum";
  }
});

/* ---------------- editar / excluir ---------------- */
function openEdit(id) {
  const m = moments.find((x) => x.id === id);
  if (!m) return;
  editingId = id;
  $("editTitleInput").value = m.title;
  $("editDate").value = m.date;
  $("editChapter").value = m.chapter || "";
  $("editNote").value = m.note || "";
  $("editFavorite").checked = !!m.favorite;
  $("editError").hidden = true;
  els.editModal.hidden = false;
}
$("editForm").addEventListener("submit", async (e) => {
  e.preventDefault();
  const sb = client();
  const btn = $("editSubmit");
  btn.disabled = true;
  try {
    const { error } = await sb.from("album_moments").update({
      title: $("editTitleInput").value.trim(),
      date: $("editDate").value,
      chapter: $("editChapter").value.trim(),
      note: $("editNote").value.trim(),
      favorite: $("editFavorite").checked
    }).eq("id", editingId);
    if (error) throw error;
    closeModals();
    toast("Alterações salvas.");
    await loadAlbum();
  } catch (err) {
    const box = $("editError");
    box.textContent = friendlyError(err);
    box.hidden = false;
  } finally {
    btn.disabled = false;
  }
});
$("deleteMomentBtn").addEventListener("click", async () => {
  const m = moments.find((x) => x.id === editingId);
  if (!m) return;
  if (!confirm(`Excluir “${m.title}” e as ${m.photos.length} fotos dele? Isso não tem volta.`)) return;
  const sb = client();
  try {
    if (m.photos.length) {
      await sb.storage.from(BUCKET).remove(m.photos.map((p) => p.storage_path));
    }
    const { error } = await sb.from("album_moments").delete().eq("id", editingId);
    if (error) throw error;
    closeModals();
    toast("Momento excluído.");
    await loadAlbum();
  } catch (err) {
    const box = $("editError");
    box.textContent = friendlyError(err);
    box.hidden = false;
  }
});

/* ---------------- tela cheia ---------------- */
function openViewer(momentId, index) {
  const m = moments.find((x) => x.id === momentId);
  if (!m || !m.photos.length) return;
  viewerState = { photos: m.photos, index, title: m.title };
  updateViewer();
  $("viewer").hidden = false;
  document.body.style.overflow = "hidden";
}
function updateViewer() {
  const p = viewerState.photos[viewerState.index];
  $("viewerImg").src = p.url || "";
  $("viewerImg").alt = viewerState.title;
  $("viewerTitle").textContent = viewerState.title;
  $("viewerCounter").textContent =
    "Foto " + (viewerState.index + 1) + " de " + viewerState.photos.length;
  $("viewerPrev").hidden = viewerState.photos.length < 2;
  $("viewerNext").hidden = viewerState.photos.length < 2;
}
function stepViewer(dir) {
  const n = viewerState.photos.length;
  viewerState.index = (viewerState.index + dir + n) % n;
  updateViewer();
}
function closeViewer() {
  $("viewer").hidden = true;
  document.body.style.overflow = "";
}
$("viewerClose").addEventListener("click", closeViewer);
$("viewerPrev").addEventListener("click", () => stepViewer(-1));
$("viewerNext").addEventListener("click", () => stepViewer(1));
$("viewer").addEventListener("click", (e) => { if (e.target.id === "viewer") closeViewer(); });
let touchX = null;
$("viewer").addEventListener("touchstart", (e) => { touchX = e.touches[0].clientX; }, { passive: true });
$("viewer").addEventListener("touchend", (e) => {
  if (touchX === null) return;
  const dx = e.changedTouches[0].clientX - touchX;
  if (Math.abs(dx) > 48) stepViewer(dx < 0 ? 1 : -1);
  touchX = null;
}, { passive: true });
document.addEventListener("keydown", (e) => {
  if ($("viewer").hidden) {
    if (e.key === "Escape") closeModals();
    return;
  }
  if (e.key === "Escape") closeViewer();
  if (e.key === "ArrowRight") stepViewer(1);
  if (e.key === "ArrowLeft") stepViewer(-1);
});

/* ---------------- ligações ---------------- */
els.addBtn.addEventListener("click", openAdd);
$("tabNew").addEventListener("click", () => setAddMode("new"));
$("tabExisting").addEventListener("click", () => setAddMode("existing"));
$("existingSelect").addEventListener("change", updateExistingHint);
document.querySelectorAll("[data-close]").forEach((b) => b.addEventListener("click", closeModals));
[els.addModal, els.editModal].forEach((modal) =>
  modal.addEventListener("click", (e) => { if (e.target === modal) closeModals(); }));
els.search.addEventListener("input", render);
els.favToggle.addEventListener("click", () => {
  favOnly = !favOnly;
  els.favToggle.setAttribute("aria-pressed", favOnly);
  render();
});

renderCover();
renderMilestones();
gate();
