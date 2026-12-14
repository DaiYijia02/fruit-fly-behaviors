/* Drosophila Social Behavior Evaluation Dashboard — Guided Scientific Flow & Feedback */
const GITHUB_REPO = 'daiyijia02/fruit-fly-behaviors';
const CONTACT_EMAIL = '';
const STORAGE_KEY_REVIEWS = 'fly_social_dashboard_reviews_v1';
const STORAGE_KEY_PROFILE = 'fly_social_dashboard_profile_v1';
const FEEDBACK_TAGS = ['Threshold', 'Biology', 'Confounder', 'Follow-up Experiment', 'Visual QC', 'Clarity'];

let DATA = null;
let KB = null;
let EV_MAP = {};
let PUB_MAP = {};
let FIG_MAP = {};
let HYP_MAP = {};
let ITEM_META = {};

let reviews = loadJson(STORAGE_KEY_REVIEWS, {});
let profile = loadJson(STORAGE_KEY_PROFILE, { name: '', affiliation: '', email: '' });

function loadJson(key, fallback) {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : fallback;
  } catch (_) { return fallback; }
}

function saveReviews() {
  try { localStorage.setItem(STORAGE_KEY_REVIEWS, JSON.stringify(reviews)); } catch (_) {}
  updateFeedbackCounters();
}

function saveProfile() {
  profile = {
    name: document.getElementById('profName')?.value.trim() || '',
    affiliation: document.getElementById('profAffiliation')?.value.trim() || '',
    email: document.getElementById('profEmail')?.value.trim() || '',
  };
  try { localStorage.setItem(STORAGE_KEY_PROFILE, JSON.stringify(profile)); } catch (_) {}
}

const esc = s => String(s ?? '').replace(/[&<>"']/g, m => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
}[m]));

function registerItem(id, meta) { ITEM_META[id] = meta; }

function showTab(tabId) {
  document.querySelectorAll('#mainNav button').forEach(btn => btn.classList.toggle('active', btn.dataset.tab === tabId));
  document.querySelectorAll('section.tab').forEach(sec => sec.classList.toggle('active', sec.id === 'tab-' + tabId));
  if (tabId === 'feedback') renderFeedbackHub();
  if (tabId === 'literature' && KB) ensureKbRendered();
  window.scrollTo({ top: 0, behavior: 'smooth' });
}

function showExpSub(sub) {
  document.querySelectorAll('#expSubnav button').forEach(b => b.classList.toggle('active', b.dataset.esub === sub));
  document.querySelectorAll('.exp-sub').forEach(el => el.classList.toggle('active', el.id === 'exp-sub-' + sub));
}

function updateFeedbackCounters() {
  const n = Object.keys(reviews).length;
  const h = document.getElementById('hdrFeedbackCount');
  const b = document.getElementById('navFeedbackBadge');
  if (h) h.textContent = n;
  if (b) b.textContent = n;
}

/* ---------- Inline Scientist Feedback Widget ---------- */

function feedbackWidgetHtml(itemId, section, title, context, tab) {
  registerItem(itemId, { section, title, context, tab });
  const rv = reviews[itemId] || {};
  const dec = rv.decision || '';
  const safeId = itemId.replace(/[^a-zA-Z0-9_-]/g, '_');
  const tags = new Set(rv.tags || []);
  const statusLabel = dec === 'approve' ? '<span class="badge ok">Approved</span>'
    : dec === 'revise' ? '<span class="badge warn">Suggest Revision</span>'
    : dec === 'flag' ? '<span class="badge bad">Flagged Issue</span>'
    : '<span class="muted" style="font-size:0.78rem;">Share feedback</span>';

  return `
    <div class="fb-bar" data-fb-id="${esc(itemId)}">
      <div class="fb-bar-row">
        <div class="fb-controls">
          <button class="btn sm ${dec === 'approve' ? 'ok-active' : ''}" onclick="setDecision('${esc(itemId)}','approve')">&#10003; Approve</button>
          <button class="btn sm ${dec === 'revise' ? 'warn-active' : ''}" onclick="setDecision('${esc(itemId)}','revise')">&#9998; Suggest Revision</button>
          <button class="btn sm ${dec === 'flag' ? 'bad-active' : ''}" onclick="setDecision('${esc(itemId)}','flag')">&#9873; Flag Issue</button>
          <button class="btn sm" onclick="toggleFbEditor('${safeId}')">${rv.note ? 'Edit Note' : '+ Note'}</button>
          <button class="btn sm" onclick="openSingleGithubIssue('${esc(itemId)}')" title="Open a pre-filled GitHub Issue">GitHub Issue &nearr;</button>
        </div>
        <div id="fb-status-${safeId}">${statusLabel}</div>
      </div>
      <div id="fb-ed-${safeId}" class="fb-editor ${rv.note ? 'open' : ''}">
        <div class="chips mb-12">
          ${FEEDBACK_TAGS.map(t => `<button class="chip-btn ${tags.has(t) ? 'selected' : ''}" onclick="toggleFbTag('${esc(itemId)}','${esc(t)}',this)">${esc(t)}</button>`).join('')}
        </div>
        <textarea id="fb-note-${safeId}" rows="2" placeholder="Add scientific feedback, biological context, or a follow-up idea..." oninput="updateFbNote('${esc(itemId)}','${safeId}')">${esc(rv.note || '')}</textarea>
        <div class="toolbar mt-8" style="margin-bottom:0;">
          <button class="btn sm primary" onclick="openSingleGithubIssue('${esc(itemId)}')">Submit via GitHub Issue &nearr;</button>
          ${dec || rv.note ? `<button class="btn sm" onclick="clearSingleReview('${esc(itemId)}')">Reset</button>` : ''}
        </div>
      </div>
    </div>`;
}

function setDecision(itemId, decision) {
  const meta = ITEM_META[itemId] || { section: 'Dashboard', title: itemId, context: '', tab: 'overview' };
  const existing = reviews[itemId] || { id: itemId, ...meta, tags: [], note: '' };
  existing.decision = existing.decision === decision ? '' : decision;
  existing.updated_at = new Date().toISOString();
  if (!existing.decision && !existing.note && !(existing.tags || []).length) delete reviews[itemId];
  else reviews[itemId] = existing;
  saveReviews();
  refreshFeedbackWidget(itemId);
  if (existing.decision && existing.decision !== 'approve') {
    const safeId = itemId.replace(/[^a-zA-Z0-9_-]/g, '_');
    document.getElementById('fb-ed-' + safeId)?.classList.add('open');
  }
}

function toggleFbEditor(safeId) { document.getElementById('fb-ed-' + safeId)?.classList.toggle('open'); }

function toggleFbTag(itemId, tag, btnEl) {
  const meta = ITEM_META[itemId] || { section: 'Dashboard', title: itemId, context: '', tab: 'overview' };
  const existing = reviews[itemId] || { id: itemId, ...meta, decision: '', tags: [], note: '' };
  const set = new Set(existing.tags || []);
  if (set.has(tag)) set.delete(tag); else set.add(tag);
  existing.tags = [...set];
  existing.updated_at = new Date().toISOString();
  reviews[itemId] = existing;
  saveReviews();
  btnEl.classList.toggle('selected', set.has(tag));
}

function updateFbNote(itemId, safeId) {
  const val = document.getElementById('fb-note-' + safeId)?.value || '';
  const meta = ITEM_META[itemId] || { section: 'Dashboard', title: itemId, context: '', tab: 'overview' };
  const existing = reviews[itemId] || { id: itemId, ...meta, decision: '', tags: [], note: '' };
  existing.note = val;
  existing.updated_at = new Date().toISOString();
  if (!existing.decision && !existing.note.trim() && !(existing.tags || []).length) delete reviews[itemId];
  else reviews[itemId] = existing;
  saveReviews();
}

function clearSingleReview(itemId) {
  delete reviews[itemId];
  saveReviews();
  refreshFeedbackWidget(itemId);
  if (document.getElementById('tab-feedback').classList.contains('active')) renderFeedbackHub();
}

function refreshFeedbackWidget(itemId) {
  const meta = ITEM_META[itemId];
  if (!meta) return;
  document.querySelectorAll(`.fb-bar[data-fb-id="${CSS.escape(itemId)}"]`).forEach(el => {
    const tmp = document.createElement('div');
    tmp.innerHTML = feedbackWidgetHtml(itemId, meta.section, meta.title, meta.context, meta.tab);
    el.replaceWith(tmp.firstElementChild);
  });
}

/* ---------- GitHub Issue & Multi-Format Export ---------- */

function buildSingleIssueBody(itemId) {
  const meta = ITEM_META[itemId] || { section: 'Dashboard', title: itemId, context: '' };
  const rv = reviews[itemId] || {};
  const lines = [
    '### Scientific Feedback Item',
    `- **Section:** ${meta.section}`,
    `- **Item ID:** \`${itemId}\``,
    `- **Title:** ${meta.title}`,
  ];
  if (meta.context) lines.push(`- **Context:** ${meta.context}`);
  if (rv.decision) lines.push(`- **Review Decision:** ${rv.decision.toUpperCase()}`);
  if (rv.tags?.length) lines.push(`- **Categories:** ${rv.tags.join(', ')}`);
  if (profile.name || profile.affiliation) lines.push(`- **Reviewer:** ${[profile.name, profile.affiliation].filter(Boolean).join(' — ')}`);
  lines.push('', '### Scientist Comments', rv.note?.trim() ? rv.note.trim() : '_Please add your feedback here._');
  return lines.join('\n');
}

function openSingleGithubIssue(itemId) {
  const meta = ITEM_META[itemId] || { section: 'Dashboard', title: itemId };
  const rv = reviews[itemId] || {};
  const prefix = rv.decision === 'flag' ? '[Flag]' : rv.decision === 'revise' ? '[Revision]' : rv.decision === 'approve' ? '[Approved]' : '[Feedback]';
  const title = `${prefix} ${meta.title}`.slice(0, 120);
  const body = buildSingleIssueBody(itemId);
  const labels = ['scientist-feedback', ...(rv.decision ? [rv.decision] : [])].join(',');
  window.open(`https://github.com/${GITHUB_REPO}/issues/new?title=${encodeURIComponent(title)}&labels=${encodeURIComponent(labels)}&body=${encodeURIComponent(body)}`, '_blank', 'noopener');
}

function buildMarkdownReport() {
  const list = Object.values(reviews);
  const lines = [
    '# Scientist Feedback Report — Drosophila Social Behavior Dashboard',
    `- **Date:** ${new Date().toISOString().slice(0, 10)}`,
    `- **Reviewer:** ${[profile.name, profile.affiliation, profile.email].filter(Boolean).join(' | ') || 'Anonymous'}`,
    `- **Items Reviewed:** ${list.length}`,
    '',
  ];
  if (!list.length) { lines.push('_No review items recorded yet._'); return lines.join('\n'); }
  for (const rv of list) {
    lines.push(`## [${(rv.decision || 'note').toUpperCase()}] ${rv.title} (\`${rv.id}\`)`);
    lines.push(`- **Section:** ${rv.section || 'Dashboard'}`);
    if (rv.context) lines.push(`- **Context:** ${rv.context}`);
    if (rv.tags?.length) lines.push(`- **Tags:** ${rv.tags.join(', ')}`);
    if (rv.note?.trim()) lines.push(`- **Comment:** ${rv.note.trim()}`);
    lines.push('');
  }
  return lines.join('\n');
}

function showToast(msg) {
  const el = document.getElementById('exportToast');
  if (!el) return;
  el.textContent = msg;
  setTimeout(() => { if (el.textContent === msg) el.textContent = ''; }, 4500);
}

function openBundledGithubIssue() {
  const list = Object.values(reviews);
  if (!list.length) { showToast('Add at least one review or comment first.'); return; }
  const md = buildMarkdownReport();
  const title = `[Scientist Review] ${list.length} item(s) — ${profile.name || 'Feedback Session'}`;
  const url = `https://github.com/${GITHUB_REPO}/issues/new?title=${encodeURIComponent(title)}&labels=scientist-feedback&body=${encodeURIComponent(md)}`;
  if (url.length > 7200) {
    navigator.clipboard?.writeText(md).catch(() => {});
    window.open(`https://github.com/${GITHUB_REPO}/issues/new?title=${encodeURIComponent(title)}&labels=scientist-feedback&body=${encodeURIComponent('Full Markdown feedback report copied to your clipboard — please paste here (Ctrl/Cmd+V).')}`, '_blank', 'noopener');
    showToast('Long report copied to clipboard — paste into the opened GitHub Issue.');
  } else {
    window.open(url, '_blank', 'noopener');
    showToast('Opened pre-filled GitHub Issue.');
  }
}

function copyFeedbackMarkdown() {
  navigator.clipboard?.writeText(buildMarkdownReport()).then(
    () => showToast('Markdown report copied to clipboard.'),
    () => showToast('Use Download .md instead.')
  );
}

function downloadFile(filename, content, mime) {
  const blob = new Blob([content], { type: mime });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1500);
}

function downloadFeedbackMarkdown() { downloadFile('scientist_feedback.md', buildMarkdownReport(), 'text/markdown;charset=utf-8'); showToast('Downloaded scientist_feedback.md.'); }
function downloadFeedbackJson() { downloadFile('scientist_feedback.json', JSON.stringify({ schema: 'drosophila_social_feedback_v1', exported_at: new Date().toISOString(), reviewer: profile, items: Object.values(reviews) }, null, 2), 'application/json'); showToast('Downloaded scientist_feedback.json.'); }
function openFeedbackEmail() { window.location.href = `mailto:${encodeURIComponent(CONTACT_EMAIL)}?subject=${encodeURIComponent('Scientific Feedback — Drosophila Social Behavior Dashboard')}&body=${encodeURIComponent(buildMarkdownReport().slice(0, 1800))}`; }
function clearAllFeedback() { if (!confirm('Clear all locally saved review notes?')) return; reviews = {}; saveReviews(); renderAll(); renderFeedbackHub(); showToast('Cleared local feedback session.'); }

function addGeneralFeedback() {
  const cat = document.getElementById('genFbCategory').value;
  const title = document.getElementById('genFbTitle').value.trim();
  const text = document.getElementById('genFbText').value.trim();
  if (!title && !text) { showToast('Enter a title or comment first.'); return; }
  const id = 'general:' + Date.now();
  reviews[id] = { id, section: 'General Study Feedback', title: title || cat, context: cat, tab: 'feedback', decision: 'general', tags: [cat], note: text, updated_at: new Date().toISOString() };
  saveReviews();
  document.getElementById('genFbTitle').value = '';
  document.getElementById('genFbText').value = '';
  renderFeedbackHub();
  showToast('Added to feedback queue.');
}

/* ---------- Media & Slow-Motion Video Helper ---------- */

function kindBadge(kind) {
  if (kind === 'canonical') return '<span class="badge ok">Canonical</span>';
  if (kind === 'confounder') return '<span class="badge bad">Confounder Check</span>';
  if (kind === 'borderline') return '<span class="badge warn">Borderline / Edge</span>';
  if (kind === 'alternate_context') return '<span class="badge blue">Alternate Context</span>';
  return '';
}

function videoPlayerHtml(uid, mp4, panel, label, caption, kind = '') {
  const hasVideo = Boolean(mp4);
  const hasPanel = Boolean(panel);
  return `
    <div class="media-card">
      <div>
        <div class="media-bar">
          <div>
            ${kindBadge(kind)}
            <div style="font-size:0.84rem;font-weight:650;margin-top:3px;">${esc(label)}</div>
          </div>
          <div class="speed-group">
            ${hasVideo ? `
              <button class="speed-btn" onclick="setVideoSpeed('${uid}',0.25,this)">0.25x</button>
              <button class="speed-btn active" onclick="setVideoSpeed('${uid}',0.5,this)">0.5x</button>
              <button class="speed-btn" onclick="setVideoSpeed('${uid}',1.0,this)">1x</button>
            ` : ''}
            ${hasVideo && hasPanel ? `<button class="speed-btn" onclick="toggleVideoPanel('${uid}',this)">Trace</button>` : ''}
          </div>
        </div>
        ${hasVideo ? `<video id="vid-${uid}" class="fly-video" src="${esc(mp4)}" controls loop muted playsinline preload="metadata" onloadedmetadata="this.playbackRate=0.5"></video>` : ''}
        ${hasPanel ? `<img id="pnl-${uid}" class="zoom-img" src="${esc(panel)}" alt="${esc(label)}" style="${hasVideo ? 'display:none;' : ''}" onclick="openLightbox('${esc(panel)}','${esc(label)}','${esc(caption || '')}')" loading="lazy" />` : ''}
      </div>
      ${caption ? `<p class="muted mt-8" style="font-size:0.8rem;margin-bottom:0;">${esc(caption)}</p>` : ''}
    </div>`;
}

function setVideoSpeed(uid, rate, btn) {
  const v = document.getElementById('vid-' + uid);
  if (v) v.playbackRate = rate;
  btn.parentElement.querySelectorAll('.speed-btn').forEach(b => { if (b.textContent.endsWith('x')) b.classList.remove('active'); });
  btn.classList.add('active');
}

function toggleVideoPanel(uid, btn) {
  const v = document.getElementById('vid-' + uid);
  const p = document.getElementById('pnl-' + uid);
  if (!v || !p) return;
  const showingPanel = p.style.display !== 'none';
  p.style.display = showingPanel ? 'none' : 'block';
  v.style.display = showingPanel ? 'block' : 'none';
  btn.textContent = showingPanel ? 'Trace' : 'Video';
}

function openLightbox(src, title, caption) {
  document.getElementById('lightboxImg').src = src;
  document.getElementById('lightboxTitle').textContent = title || 'Figure';
  document.getElementById('lightboxCaption').textContent = caption || '';
  document.getElementById('lightboxModal').classList.add('open');
}
function closeLightbox() { document.getElementById('lightboxModal').classList.remove('open'); }

function jumpToChapter(chapterKey) {
  showTab('hypotheses');
  showExpSub('chapters');
  setTimeout(() => {
    document.getElementById('chapter-' + chapterKey)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }, 60);
}

/* ---------- 0. README OVERVIEW ---------- */

function renderOverview() {
  const ov = DATA.overview;
  document.getElementById('siteTitle').textContent = DATA.meta.title;
  document.getElementById('siteSubtitle').textContent = DATA.meta.subtitle;

  document.getElementById('readmeLead').textContent = ov.readme.lead;
  document.getElementById('readmeBody').innerHTML = ov.readme.body.map(p => `<p>${esc(p)}</p>`).join('');

  document.getElementById('heroTeasers').innerHTML = (ov.hero_teasers || []).map((t, i) => `
    <div class="card" style="display:flex;flex-direction:column;justify-content:space-between;gap:10px;">
      <div>
        <span class="badge ${t.tab === 'hypotheses' ? 'ok' : 'blue'}">${esc(t.badge)}</span>
        <h3 class="mt-8" style="font-size:0.96rem;">${esc(t.title)}</h3>
        ${t.mp4 ? `<video class="fly-video mt-8" src="${esc(t.mp4)}" autoplay loop muted playsinline preload="metadata" onloadedmetadata="this.playbackRate=0.5"></video>` : ''}
        <p class="muted mt-8" style="font-size:0.84rem;">${esc(t.caption)}</p>
      </div>
      <div><button class="btn sm ${t.tab === 'hypotheses' ? 'disc-btn' : 'primary'}" onclick="showTab('${esc(t.tab)}')">Explore &rarr;</button></div>
    </div>`).join('');

  const evalGrp = (ov.roadmap_groups || []).find(g => g.id === 'evaluating');
  const discGrp = (ov.roadmap_groups || []).find(g => g.id === 'discovery');
  const chapters = DATA.hypotheses.chapters || [];

  const evalHtml = evalGrp ? `
    <div class="track-panel eval">
      <div class="track-panel-head">
        <span class="rail-tag eval">Track 1 · Evaluate</span>
        <h3>${esc(evalGrp.title)}</h3>
        <p class="muted" style="margin:0;">${esc(evalGrp.subtitle)}</p>
      </div>
      <div class="track-panel-body">
        ${evalGrp.items.map(r => `
          <div class="track-row" onclick="showTab('${esc(r.tab)}')" role="button" tabindex="0">
            <div class="track-step">${esc(r.num)}</div>
            <div>
              <div class="track-row-title">${esc(r.title)}</div>
              <div class="track-row-desc">${esc(r.summary)}</div>
              <div class="track-row-ask"><strong>Feedback:</strong> ${esc(r.ask)}</div>
            </div>
            <div class="track-arrow">&rarr;</div>
          </div>`).join('')}
      </div>
    </div>` : '';

  const discHtml = discGrp ? `
    <div class="track-panel disc">
      <div class="track-panel-head">
        <span class="rail-tag disc">Track 2 · Discover</span>
        <h3>${esc(discGrp.title)}</h3>
        <p class="muted" style="margin:0;">${esc(discGrp.subtitle)}</p>
      </div>
      <div class="track-panel-body">
        ${chapters.map(ch => `
          <div class="track-row" onclick="jumpToChapter('${esc(ch.key)}')" role="button" tabindex="0">
            <div class="track-step">C${ch.number}</div>
            <div>
              <div class="track-row-title">${esc(ch.title.replace(/^Chapter \d+ — /, ''))}</div>
              <div class="track-row-desc">${esc(ch.question)}</div>
              <div class="track-row-ask">${ch.verdicts.agrees}/${ch.hypothesis_codes.length} agree with flies &middot; ${ch.clips.length} paired videos</div>
            </div>
            <div class="track-arrow">&rarr;</div>
          </div>`).join('')}
        <div class="track-future-note">Sensory &amp; Circuit Experiments is the first Discovery module &mdash; additional discovery studies will slot directly into this track.</div>
      </div>
    </div>` : '';

  document.getElementById('readmeRoadmap').innerHTML = evalHtml + discHtml;

  document.getElementById('readmeTakeaways').innerHTML = ov.takeaways.map(t => `<li>${esc(t)}</li>`).join('');

  const scImg = document.getElementById('overviewScorecardImg');
  if (ov.scorecard_png && scImg) {
    scImg.src = ov.scorecard_png;
    scImg.onclick = () => openLightbox(ov.scorecard_png, '20 Social Hypotheses Scorecard', 'Agreement breakdown across all 5 thematic chapters.');
  }

  document.getElementById('feedbackGuideList').innerHTML = ov.feedback_guide.map(s => `<li>${esc(s)}</li>`).join('');

  const si = DATA.hypotheses.sensory_interface;
  document.getElementById('sensoryBoundaryBox').innerHTML = `
    <div class="mb-8"><span class="badge blue">Architecture</span> <span style="font-size:0.86rem;">${esc(si.backbone)}</span></div>
    <div class="mb-12"><span class="badge blue">Output</span> <span style="font-size:0.86rem;">${esc(si.output)}</span></div>
    <strong style="font-size:0.86rem;color:var(--ok);">Available Sensory Inputs</strong>
    <ul class="boundary-list">${si.available_channels.map(x => `<li>${esc(x)}</li>`).join('')}</ul>
    <strong style="font-size:0.86rem;color:var(--bad);">Absent Modalities (Channel-Gap Diagnostics)</strong>
    <ul class="boundary-list">${si.absent_channels.map(x => `<li>${esc(x)}</li>`).join('')}</ul>`;

  document.getElementById('modelsTable').innerHTML = `
    <thead><tr><th>Model</th><th class="num">Params</th><th>Training Population &amp; Role</th></tr></thead>
    <tbody>${DATA.hypotheses.models.map(m => `<tr><td><strong>${esc(m.name)}</strong></td><td class="num">${esc(m.params)}</td><td><div>${esc(m.training_data)}</div><div class="muted">${esc(m.role)}</div></td></tr>`).join('')}</tbody>`;
}

/* ---------- 1. BEHAVIOR DEFINITIONS & QC ---------- */

function initConceptFilters() {
  const domains = [...new Set(DATA.concepts.concepts.map(c => c.domain))];
  document.getElementById('conceptDomain').innerHTML = '<option value="">All behavioral domains</option>' +
    domains.map(d => `<option value="${esc(d)}">${esc(d)}</option>`).join('');
}

function renderConcepts() {
  const q = (document.getElementById('conceptSearch').value || '').toLowerCase();
  const dom = document.getElementById('conceptDomain').value;
  const kind = document.getElementById('conceptKind').value;
  const all = DATA.concepts.concepts;
  const filtered = all.filter(c => {
    if (dom && c.domain !== dom) return false;
    if (kind && c.kind !== kind) return false;
    if (q && !`${c.name} ${c.plain_summary} ${c.formula} ${c.literature} ${c.rationale}`.toLowerCase().includes(q)) return false;
    return true;
  });

  const s = DATA.concepts.summary;
  document.getElementById('conceptSummaryChips').innerHTML = `
    <span class="badge blue">Showing ${filtered.length} of ${all.length} concepts</span>
    <span class="badge">${s.n_kinematic} kinematic + ${s.n_jaaba} JAABA</span>
    <span class="badge">${s.total_bouts.toLocaleString()} clean bouts across ${s.n_videos} videos</span>
    ${s.overview_distribution_png ? `<button class="chip-btn" onclick="openLightbox('${esc(s.overview_distribution_png)}','Combined Empirical Feature Distributions','Overview across all behavioral recordings.')">View Combined Feature Distributions</button>` : ''}
    ${s.overview_tuning_png ? `<button class="chip-btn" onclick="openLightbox('${esc(s.overview_tuning_png)}','Cross-Concept Bout-Tuning Overview','Raw runs to clean bouts across all 15 channels.')">View Bout-Tuning Overview</button>` : ''}`;

  document.getElementById('conceptsList').innerHTML = filtered.map(c => {
    const bt = c.bout_tuning;
    const medStr = bt.median_bout_duration_s != null ? `${bt.median_bout_duration_s} s median` : '';
    const clips = c.media.clips || [];
    const primaryThree = clips.slice(0, 3);
    const overflowClips = clips.slice(3);
    const hasPlots = c.media.distribution_png || c.media.tuning_png || (c.media.extra_figs || []).length;

    return `
      <article class="card">
        <div class="card-head-row">
          <div>
            <h3>${esc(c.name)}</h3>
            <p class="prose" style="margin:4px 0 8px;">${esc(c.plain_summary)}</p>
            <div class="chips">
              <span class="badge blue">${esc(c.domain)}</span>
              <span class="badge">${esc(c.kind)}</span>
              <span class="badge ok">${esc(c.qc_status)}</span>
              ${bt.total_bouts ? `<span class="badge">${bt.total_bouts.toLocaleString()} bouts (${esc(medStr)})</span>` : ''}
            </div>
          </div>
          <div class="muted" style="font-size:0.79rem;text-align:right;">
            <div><strong>3-Stage Bout Filter (${esc(bt.timescale)})</strong></div>
            <div>min run ${esc(bt.min_raw_run_frames)} f &middot; merge gap ${esc(bt.merge_gap_seconds)} s &middot; min bout ${esc(bt.min_bout_duration_seconds)} s</div>
          </div>
        </div>

        <div class="formula-box">${esc(c.formula)}</div>

        <div class="clip-grid-3 mt-12">
          ${primaryThree.map((cl, i) => videoPlayerHtml(`c_${c.slug}_${i}`, cl.mp4, cl.panel, cl.label, cl.caption, cl.kind)).join('')}
        </div>

        ${overflowClips.length ? `
          <details class="fold">
            <summary>Show ${overflowClips.length} Additional Edge-Case / Confounder Clip(s)</summary>
            <div class="clip-grid-3 mt-12">
              ${overflowClips.map((cl, i) => videoPlayerHtml(`c_${c.slug}_ov_${i}`, cl.mp4, cl.panel, cl.label, cl.caption, cl.kind)).join('')}
            </div>
          </details>` : ''}

        <div class="mt-12 prose" style="font-size:0.89rem;">
          <p><strong>Why this threshold:</strong> ${esc(c.rationale)}</p>
          <p class="muted" style="margin-bottom:0;"><strong>Literature provenance:</strong> ${esc(c.literature)}</p>
        </div>

        ${hasPlots ? `
          <details class="fold">
            <summary>Inspect Empirical Feature Distributions &amp; 6-Panel Bout-Tuning Sweep</summary>
            <div class="two-col grid mt-12">
              ${c.media.distribution_png ? `<div class="fig-card"><strong style="font-size:0.84rem;">Stratified Feature Distributions</strong><img class="zoom-img" src="${esc(c.media.distribution_png)}" alt="${esc(c.name)} distributions" onclick="openLightbox('${esc(c.media.distribution_png)}','${esc(c.name)} — Feature Distributions','Empirical distributions with literature and selected thresholds marked.')" loading="lazy" /></div>` : ''}
              ${c.media.tuning_png ? `<div class="fig-card"><strong style="font-size:0.84rem;">3-Stage Bout-Tuning Sweep</strong><img class="zoom-img" src="${esc(c.media.tuning_png)}" alt="${esc(c.name)} bout tuning" onclick="openLightbox('${esc(c.media.tuning_png)}','${esc(c.name)} — Bout-Tuning Diagnostics','Run-length filter, inter-run gap merge sweep, duration cutoff, and condition breakdown.')" loading="lazy" /></div>` : ''}
              ${(c.media.extra_figs || []).map(ef => `<div class="fig-card"><strong style="font-size:0.84rem;">${esc(ef.label)}</strong><img class="zoom-img" src="${esc(ef.src)}" alt="${esc(ef.label)}" onclick="openLightbox('${esc(ef.src)}','${esc(c.name)} — ${esc(ef.label)}','')" loading="lazy" /></div>`).join('')}
            </div>
          </details>` : ''}

        ${feedbackWidgetHtml(c.id, 'Part 1: Behavior Definitions', c.name, `Formula: ${c.formula}`, 'concepts')}
      </article>`;
  }).join('') || '<div class="card muted">No concepts match your current filters.</div>';

  document.getElementById('partnerClipsGrid').innerHTML = (DATA.concepts.partner_clips || []).map((cl, i) =>
    videoPlayerHtml('pt_' + i, cl.mp4, cl.panel, cl.label, cl.caption, 'canonical')
  ).join('');

  document.getElementById('partnerRulesList').innerHTML = DATA.concepts.partner_rules.map(pr => `
    <div class="media-card">
      <div class="card-head-row"><strong>${esc(pr.name)}</strong><span class="badge">${esc(pr.provenance)}</span></div>
      <div class="formula-box" style="margin:6px 0;">${esc(pr.formula)}</div>
      <p class="muted" style="margin:0;">${esc(pr.purpose)}</p>
      ${feedbackWidgetHtml('partner:' + pr.id, 'Part 1: Partner Attribution', pr.name, pr.formula, 'concepts')}
    </div>`).join('');
}

/* ---------- 2. REAL-FLY ETHOGRAMS & TRANSITIONS ---------- */

function renderTransitions() {
  const tr = DATA.transitions;

  document.getElementById('transitionStoryPoints').innerHTML = tr.story_points.map(pt => `
    <article class="card">
      <div class="story-point-card">
        <div>
          <span class="badge blue">${esc(pt.tag)}</span>
          <h3 class="mt-8">${esc(pt.title)}</h3>
          <p class="prose">${esc(pt.summary)}</p>
        </div>
        ${pt.figure ? `<div class="focused-fig-box"><img class="zoom-img" src="${esc(pt.figure)}" alt="${esc(pt.title)}" onclick="openLightbox('${esc(pt.figure)}','${esc(pt.title)}','${esc(pt.summary)}')" loading="lazy" /></div>` : ''}
      </div>
      ${feedbackWidgetHtml(pt.id, 'Part 2: Real Ethograms', pt.title, pt.summary, 'transitions')}
    </article>`).join('');

  document.getElementById('transitionRegimes').innerHTML = tr.regime_galleries.map((reg, rIdx) => `
    <article class="card">
      <div class="mb-12">
        <h3>${esc(reg.title)}</h3>
        <p class="muted">${esc(reg.subtitle)}</p>
      </div>
      <div class="clip-grid-3">
        ${reg.clips.map((cl, cIdx) => videoPlayerHtml(`tr_${rIdx}_${cIdx}`, cl.mp4, cl.panel, cl.title, `${cl.condition_label} · ${cl.takeaway}`)).join('')}
      </div>
      ${feedbackWidgetHtml('regime:' + reg.key, 'Part 2: Real Sequence Animations', reg.title, reg.subtitle, 'transitions')}
    </article>`).join('');

  const sel = document.getElementById('groupSelect');
  sel.innerHTML = tr.groups.map(g => `<option value="${esc(g.key)}">${esc(g.label)}</option>`).join('');
  if (tr.groups[0]) sel.value = tr.groups[0].key;
  renderTransitionGroup();

  document.getElementById('transitionFullFigures').innerHTML = tr.full_figures.map(f => `
    <div class="card fig-card">
      <strong>${esc(f.title)}</strong>
      <img class="zoom-img" src="${esc(f.src)}" alt="${esc(f.title)}" onclick="openLightbox('${esc(f.src)}','${esc(f.title)}','${esc(f.caption)}')" loading="lazy" />
      <p class="muted">${esc(f.caption)}</p>
    </div>`).join('');
}

function transitionPairsTable(title, col1, col2, rows) {
  if (!rows.length) return `<div class="muted">No enriched pairs above threshold.</div>`;
  return `
    <div>
      <h4 class="mb-8">${esc(title)}</h4>
      <div class="table-wrap">
        <table>
          <thead><tr><th>${esc(col1)}</th><th>${esc(col2)}</th><th class="num">Prob</th><th class="num">Lift</th></tr></thead>
          <tbody>${rows.slice(0, 8).map(r => `<tr>
            <td><strong>${esc(r.from)}</strong></td>
            <td>${esc(r.to)}</td>
            <td class="num">${r.prob_pct != null ? r.prob_pct + '%' : '—'}</td>
            <td class="num"><span class="badge ${r.lift >= 3 ? 'ok' : r.lift >= 1.8 ? 'blue' : ''}">${r.lift != null ? r.lift + 'x' : '—'}</span></td>
          </tr>`).join('')}</tbody>
        </table>
      </div>
    </div>`;
}

function renderTransitionGroup() {
  const key = document.getElementById('groupSelect').value;
  const grp = DATA.transitions.groups.find(g => g.key === key) || DATA.transitions.groups[0];
  if (!grp) return;
  document.getElementById('groupMeta').textContent = `${grp.fly_minutes.toLocaleString()} fly-minutes (${grp.valid_fly_frames.toLocaleString()} tracked frames)`;

  document.getElementById('groupDetailArea').innerHTML = `
    <div class="table-wrap mb-16">
      <table>
        <thead><tr><th>Behavior Channel</th><th class="num">Occupancy (%)</th><th class="num">Bouts / min</th><th class="num">Mean Dur (s)</th><th class="num">Total Bouts</th></tr></thead>
        <tbody>${grp.ethogram.map(r => `<tr>
          <td><strong>${esc(r.behavior)}</strong></td>
          <td class="num">${r.occupancy_pct.toFixed(2)}%</td>
          <td class="num">${r.bouts_per_min.toFixed(2)}</td>
          <td class="num">${r.mean_bout_dur_s.toFixed(2)}</td>
          <td class="num">${r.bout_count.toLocaleString()}</td>
        </tr>`).join('')}</tbody>
      </table>
    </div>
    <div class="three-col grid">
      ${transitionPairsTable('Top Within-Fly Transitions (<= 1.0 s)', 'From', 'Next', grp.top_actor_transitions)}
      ${transitionPairsTable('Top Partner Triggers of Actor Onset', 'Partner', 'Actor Onset', grp.top_dyadic_triggers)}
      ${transitionPairsTable('Top Partner Responses to Actor Bout', 'Actor', 'Partner Response', grp.top_dyadic_responses)}
    </div>`;
}

/* ---------- 3. REAL VS. MODEL EVALUATION ---------- */

function renderRealVsModel() {
  const rvm = DATA.real_vs_model;

  document.getElementById('rvmVerdictActs').innerHTML = rvm.verdict_acts.map((act, aIdx) => `
    <article class="card">
      <div class="story-point-card mb-16">
        <div>
          <span class="badge ${act.key === 'strong_match' ? 'ok' : 'bad'}">${esc(act.badge)}</span>
          <h3 class="mt-8">${esc(act.title)}</h3>
          <p class="prose">${esc(act.summary)}</p>
        </div>
        ${act.figure ? `<div class="focused-fig-box"><img class="zoom-img" src="${esc(act.figure)}" alt="${esc(act.title)}" onclick="openLightbox('${esc(act.figure)}','${esc(act.title)}','${esc(act.summary)}')" loading="lazy" /></div>` : ''}
      </div>
      <h4 class="mb-8">Side-by-Side Videos (Left: Real Fly · Right: Simulated Fly)</h4>
      <div class="clip-grid-3">
        ${act.clips.map((ex, cIdx) => videoPlayerHtml(`sbs_${aIdx}_${cIdx}`, ex.mp4, ex.panel, ex.title, `${ex.stratum} · ${ex.takeaway}`)).join('')}
      </div>
      ${feedbackWidgetHtml(act.id, 'Part 3: Real vs. Model Evaluation', act.title, act.summary, 'real_vs_model')}
    </article>`).join('');

  document.getElementById('rvmCorrTable').innerHTML = `
    <thead><tr><th>Behavior</th><th class="num">Real</th><th class="num">Model</th><th class="num">MAE (pp)</th><th class="num">Pearson r</th></tr></thead>
    <tbody>${rvm.correlations.map(r => `<tr>
      <td><strong>${esc(r.metric)}</strong></td>
      <td class="num">${r.real_mean_pct.toFixed(1)}%</td>
      <td class="num">${r.model_mean_pct.toFixed(1)}%</td>
      <td class="num">${r.mae_pp.toFixed(1)}</td>
      <td class="num">${r.pearson_r != null ? `<span class="badge ${r.pearson_r >= 0.7 ? 'ok' : r.pearson_r >= 0.4 ? 'warn' : 'bad'}">${r.pearson_r.toFixed(2)}</span>` : '<span class="badge bad">0% model</span>'}</td>
    </tr>`).join('')}</tbody>`;

  document.getElementById('rvmKinTable').innerHTML = `
    <thead><tr><th>Kinematic Feature</th><th class="num">Real (25 / 50 / 75%)</th><th class="num">Model (25 / 50 / 75%)</th></tr></thead>
    <tbody>${rvm.kinematics.map(k => `<tr><td><strong>${esc(k.feature)}</strong></td><td class="num">${k.real_p25_p50_p75.join(' / ')}</td><td class="num">${k.model_p25_p50_p75.join(' / ')}</td></tr>`).join('')}</tbody>`;

  const expSel = document.getElementById('rvmExpSelect');
  expSel.innerHTML = rvm.experiments.map(e => `<option value="${esc(e.key)}">${esc(e.label)}</option>`).join('');
  if (rvm.experiments[0]) expSel.value = rvm.experiments[0].key;
  onRvmExpChange();

  document.getElementById('rvmFigures').innerHTML = rvm.figures.map(f => `
    <div class="card fig-card">
      <strong>${esc(f.title)}</strong>
      <img class="zoom-img" src="${esc(f.src)}" alt="${esc(f.title)}" onclick="openLightbox('${esc(f.src)}','${esc(f.title)}','${esc(f.caption)}')" loading="lazy" />
      <p class="muted">${esc(f.caption)}</p>
    </div>`).join('');

  document.getElementById('rvmInterventionClips').innerHTML = rvm.intervention_clips.map((cl, i) =>
    videoPlayerHtml('intclip_' + i, cl.mp4, cl.panel, cl.title, cl.takeaway)
  ).join('');

  initRvmAllBehaviors();
}

let activeRvmBehSlug = null;

function initRvmAllBehaviors() {
  const list = DATA.real_vs_model.all_behaviors_gallery || [];
  if (!list.length) return;
  if (!activeRvmBehSlug) activeRvmBehSlug = list[0].slug;
  document.getElementById('rvmAllBehPills').innerHTML = list.map(b =>
    `<button class="chip-btn ${b.slug === activeRvmBehSlug ? 'selected' : ''}" onclick="selectRvmBehavior('${esc(b.slug)}')">${esc(b.short_label)}</button>`
  ).join('');
  renderRvmAllBehaviorClips();
}

function selectRvmBehavior(slug) {
  activeRvmBehSlug = slug;
  initRvmAllBehaviors();
}

function renderRvmAllBehaviorClips() {
  const list = DATA.real_vs_model.all_behaviors_gallery || [];
  const beh = list.find(b => b.slug === activeRvmBehSlug) || list[0];
  if (!beh) return;
  document.getElementById('rvmAllBehClips').innerHTML = `
    <div class="mb-12">
      <h4 style="font-size:1rem;margin-bottom:4px;">${esc(beh.label)} — 3 Real vs. Simulated Examples</h4>
      <p class="muted" style="margin:0;">Left panel shows what the real fly did next; right panel shows the All-Fly model simulation from the same moment.</p>
    </div>
    <div class="clip-grid-3">
      ${beh.clips.map((cl, idx) => videoPlayerHtml(`rvm_all_${beh.slug}_${idx}`, cl.mp4, cl.panel, cl.subtitle || cl.title, cl.takeaway)).join('')}
    </div>
    ${feedbackWidgetHtml(beh.id, 'Part 3: All-Behavior Real vs. Model Gallery', `${beh.label} (Real vs. Simulated)`, `3 paired side-by-side examples for ${beh.label}`, 'real_vs_model')}`;
}

function onRvmExpChange() {
  const ekey = document.getElementById('rvmExpSelect').value;
  const exp = DATA.real_vs_model.experiments.find(e => e.key === ekey) || DATA.real_vs_model.experiments[0];
  if (!exp) return;
  document.getElementById('rvmExpSelect').value = exp.key;
  const mSel = document.getElementById('rvmModelSelect');
  mSel.innerHTML = exp.models.map(m => `<option value="${esc(m.model_key)}">${esc(m.model_label)}</option>`).join('');
  if (exp.models[0]) mSel.value = exp.models[0].model_key;
  onRvmModelChange();
}

function onRvmModelChange() {
  const ekey = document.getElementById('rvmExpSelect').value;
  const mkey = document.getElementById('rvmModelSelect').value;
  const exp = DATA.real_vs_model.experiments.find(e => e.key === ekey) || DATA.real_vs_model.experiments[0];
  const mod = exp?.models.find(m => m.model_key === mkey) || exp?.models[0];
  if (!mod) return;
  document.getElementById('rvmModelSelect').value = mod.model_key;
  const sSel = document.getElementById('rvmStratumSelect');
  sSel.innerHTML = mod.strata.map(s => `<option value="${esc(s.key)}">${esc(s.label)} (N=${s.n_events})</option>`).join('');
  if (mod.strata[0]) sSel.value = mod.strata[0].key;
  const modeSel = document.getElementById('rvmModeSelect');
  const cfOpts = (mod.strata[0]?.counterfactuals || []).map(cf => `<option value="cf:${esc(cf.condition_key)}">Counterfactual: ${esc(cf.condition_label)} vs Baseline</option>`).join('');
  modeSel.innerHTML = `<option value="vs_real">Model Baseline vs. Real Fly</option>` + cfOpts;
  modeSel.value = 'vs_real';
  renderRvmEffects();
}

function ciBarHtml(deltaPp) {
  const clamped = Math.max(-40, Math.min(40, deltaPp));
  const widthPct = Math.abs(clamped) / 40 * 50;
  const leftPct = clamped >= 0 ? 50 : 50 - widthPct;
  return `<span class="ci-bar-wrap"><span class="ci-bar-track"><span class="ci-bar-zero"></span><span class="ci-bar-fill ${clamped >= 0 ? 'pos' : 'neg'}" style="left:${leftPct.toFixed(1)}%;width:${widthPct.toFixed(1)}%;"></span></span></span>`;
}

function renderRvmEffects() {
  const ekey = document.getElementById('rvmExpSelect').value;
  const mkey = document.getElementById('rvmModelSelect').value;
  const skey = document.getElementById('rvmStratumSelect').value;
  const mode = document.getElementById('rvmModeSelect').value || 'vs_real';
  const exp = DATA.real_vs_model.experiments.find(e => e.key === ekey) || DATA.real_vs_model.experiments[0];
  const mod = exp?.models.find(m => m.model_key === mkey) || exp?.models[0];
  const str = mod?.strata.find(s => s.key === skey) || mod?.strata[0];
  if (!str) return;

  let rows = str.baseline_vs_real, colA = 'Real (%)', colB = 'Model (%)', deltaCol = 'Model - Real';
  if (mode !== 'vs_real') {
    const cf = str.counterfactuals.find(c => c.condition_key === mode.replace(/^cf:/, ''));
    rows = cf?.rows || [];
    colA = 'Baseline (%)'; colB = 'Intervened (%)'; deltaCol = 'Causal Shift';
  }
  document.getElementById('rvmEffectsTable').innerHTML = `
    <div class="table-wrap">
      <table>
        <thead><tr><th>Behavior</th><th class="num">${colA}</th><th class="num">${colB}</th><th class="num">${deltaCol}</th><th class="num">95% Bootstrap CI</th><th>Direction</th></tr></thead>
        <tbody>${rows.map(r => {
          const valA = mode === 'vs_real' ? r.real_pct : r.baseline_pct;
          const valB = mode === 'vs_real' ? r.model_pct : r.intervened_pct;
          const sig = (r.ci_lo_pp > 0 || r.ci_hi_pp < 0);
          return `<tr>
            <td><strong>${esc(r.behavior)}</strong></td>
            <td class="num">${valA != null ? valA.toFixed(1) + '%' : '—'}</td>
            <td class="num">${valB != null ? valB.toFixed(1) + '%' : '—'}</td>
            <td class="num"><span class="badge ${sig ? (r.delta_pp > 0 ? 'ok' : 'bad') : ''}">${r.delta_pp > 0 ? '+' : ''}${r.delta_pp.toFixed(1)} pp</span></td>
            <td class="num mono">[${r.ci_lo_pp >= 0 ? '+' : ''}${r.ci_lo_pp.toFixed(1)}, ${r.ci_hi_pp >= 0 ? '+' : ''}${r.ci_hi_pp.toFixed(1)}]</td>
            <td>${ciBarHtml(r.delta_pp)}</td>
          </tr>`;
        }).join('')}</tbody>
      </table>
    </div>`;
}

/* ---------- 4. CAUSAL EXPERIMENTS & MECHANISMS (5 THEMATIC CHAPTERS) ---------- */

function verdictBadge(agree) {
  if (agree === 'agrees') return '<span class="badge ok">Agrees</span>';
  if (agree === 'partial') return '<span class="badge warn">Partial</span>';
  if (agree === 'disagrees') return '<span class="badge bad">Disagrees</span>';
  return `<span class="badge">${esc(agree)}</span>`;
}

function initHypotheses() {
  const s = DATA.hypotheses.summary;
  document.getElementById('hypScorecardChips').innerHTML = `
    <span class="badge dark">All ${s.total} Tests Completed</span>
    <span class="badge ok">${s.verdicts.agrees} Agrees</span>
    <span class="badge warn">${s.verdicts.partial} Partial</span>
    <span class="badge bad">${s.verdicts.disagrees} Disagrees</span>
    <span class="badge blue">5 Chapters · 15 Paired Videos</span>`;

  document.getElementById('chapterJumpBar').innerHTML = DATA.hypotheses.chapters.map(ch =>
    `<a class="jump-pill" href="#chapter-${esc(ch.key)}">Ch ${ch.number}: ${esc(ch.title.replace(/^Chapter \d+ — /, ''))} (${ch.verdicts.agrees}/${ch.hypothesis_codes.length} agree)</a>`
  ).join('');

  renderChapters();

  document.getElementById('studyFiguresGrid').innerHTML = DATA.hypotheses.figures.map(f => `
    <div class="card fig-card">
      <div class="card-head-row"><strong>${esc(f.title)}</strong><div class="chips">${f.hypotheses.map(h => `<span class="badge blue">${esc(h)}</span>`).join('')}</div></div>
      <img class="zoom-img" src="${esc(f.src)}" alt="${esc(f.title)}" onclick="openLightbox('${esc(f.src)}','${esc(f.title)}','${esc(f.caption)}')" loading="lazy" />
      <p class="muted">${esc(f.caption)}</p>
      ${feedbackWidgetHtml(f.id, 'Part 4: Publication Figures', f.title, f.caption, 'hypotheses')}
    </div>`).join('');

  document.getElementById('cohortQcGrid').innerHTML = DATA.hypotheses.cohort_qc.map(c => `
    <div class="card fig-card">
      <div class="card-head-row">
        <strong>${esc(c.title)}</strong>
        <div class="chips"><span class="badge">${c.n_events} events / ${c.n_videos} videos</span><span class="badge ${c.verdict.includes('caveat') ? 'warn' : 'ok'}">${esc(c.verdict)}</span></div>
      </div>
      <img class="zoom-img" src="${esc(c.src)}" alt="${esc(c.title)}" onclick="openLightbox('${esc(c.src)}','${esc(c.title)}','${esc(c.caveat)}')" loading="lazy" />
      <p class="muted"><strong>Visual QC Note:</strong> ${esc(c.caveat)}</p>
      ${feedbackWidgetHtml(c.id, 'Part 4: Cohort Quality Control', c.title, c.caveat, 'hypotheses')}
    </div>`).join('');

  document.getElementById('refinedTable').innerHTML = `
    <thead><tr><th>Topic</th><th>Earlier Single-Behavior Observation</th><th>Multi-Behavior Mechanistic Resolution</th></tr></thead>
    <tbody>${DATA.hypotheses.refined_chasing_insights.map(r => `<tr><td><strong>${esc(r.topic)}</strong></td><td class="muted">${esc(r.prior_finding)}</td><td>${esc(r.refinement)}</td></tr>`).join('')}</tbody>`;
}

function renderChapters() {
  const q = (document.getElementById('hypSearch').value || '').toLowerCase();
  const verd = document.getElementById('hypVerdict').value;
  const reach = document.getElementById('hypReach').value;

  const html = DATA.hypotheses.chapters.map((ch, chIdx) => {
    const chHyps = ch.hypothesis_codes.map(code => HYP_MAP[code]).filter(Boolean).filter(h => {
      if (verd && h.agreement !== verd) return false;
      if (reach && h.reachable !== reach) return false;
      if (q && !`${h.code} ${h.title} ${h.fly_finding} ${h.short_outcome} ${h.model_result}`.toLowerCase().includes(q)) return false;
      return true;
    });
    if (!chHyps.length && (q || verd || reach)) return '';

    return `
      <section class="card chapter-card" id="chapter-${esc(ch.key)}">
        <div class="card-head-row">
          <div>
            <div class="chips mb-8">
              <span class="badge dark">Chapter ${ch.number}</span>
              <span class="badge ok">${ch.verdicts.agrees} agree</span>
              ${ch.verdicts.partial ? `<span class="badge warn">${ch.verdicts.partial} partial</span>` : ''}
              ${ch.verdicts.disagrees ? `<span class="badge bad">${ch.verdicts.disagrees} disagrees</span>` : ''}
            </div>
            <h3>${esc(ch.title)}</h3>
            <div class="chapter-q">${esc(ch.question)}</div>
            <p class="prose">${esc(ch.synthesis)}</p>
            <div class="ask-banner" style="margin-top:8px;"><strong>Question for scientists:</strong> ${esc(ch.feedback_prompt)}</div>
          </div>
        </div>

        ${ch.focused_figure ? `
          <div class="focused-fig-box mt-16">
            <img class="zoom-img" src="${esc(ch.focused_figure)}" alt="${esc(ch.title)} summary figure" onclick="openLightbox('${esc(ch.focused_figure)}','${esc(ch.title)}','${esc(ch.synthesis)}')" loading="lazy" />
          </div>` : ''}

        ${(ch.clips || []).length ? `
          <div class="mt-20">
            <h4 class="mb-8">Paired Videos: Baseline vs. Edited Input (${ch.clips.length} Examples · Same Event &amp; Random Seed)</h4>
            <div class="clip-grid-3">
              ${ch.clips.map((cl, i) => videoPlayerHtml(`exp_${chIdx}_${i}`, cl.mp4, cl.panel, cl.title, cl.takeaway)).join('')}
            </div>
          </div>` : ''}

        <div class="mt-20">
          <h4 class="mb-8">Hypotheses in This Chapter (${chHyps.length})</h4>
          <div class="stack" style="gap:12px;">
            ${chHyps.map(h => {
              const figs = (h.linked_figures || []).map(fid => FIG_MAP[fid]).filter(Boolean);
              return `
                <article class="hyp-mini-card" id="card-${esc(h.code)}">
                  <div class="card-head-row">
                    <div class="chips">
                      <span class="badge dark">${esc(h.code)}</span>
                      ${verdictBadge(h.agreement)}
                      <span class="badge ${h.reachable === 'yes' ? 'ok' : h.reachable === 'no' ? 'bad' : 'warn'}">Sensory reachability: ${esc(h.reachable)}</span>
                    </div>
                  </div>
                  <h4 class="mt-8" style="font-size:0.96rem;">${esc(h.title)}</h4>
                  <div class="hyp-3line">
                    <div><span class="row-lbl">In real flies:</span> ${esc(h.fly_finding)}</div>
                    <div><span class="row-lbl">What we intervened on:</span> ${esc(h.input_edit)}</div>
                    <div><span class="row-lbl">What FlyLLM did:</span> ${esc(h.short_outcome)}</div>
                  </div>
                  <details class="fold">
                    <summary>Detailed Quantitative Metrics, Controls &amp; Linked Figures (${figs.length})</summary>
                    <div class="mt-12" style="font-size:0.87rem;">
                      <div class="quote-box"><strong>Full verified readout:</strong> ${esc(h.model_result)}</div>
                      <p class="muted"><strong>Reachability note:</strong> ${esc(h.reachable_reason)}</p>
                      <p><strong>Models tested:</strong> ${h.models_tested.map(m => `<span class="badge">${esc(m)}</span>`).join(' ')}</p>
                      ${h.controls.length ? `<p class="muted"><strong>Controls:</strong> ${esc(h.controls.join(' · '))}</p>` : ''}
                      ${figs.length ? `<div class="two-col grid mt-12">${figs.map(f => `<div class="fig-card"><strong style="font-size:0.83rem;">${esc(f.title)}</strong><img class="zoom-img" src="${esc(f.src)}" alt="${esc(f.title)}" onclick="openLightbox('${esc(f.src)}','${esc(f.title)}','${esc(f.caption)}')" loading="lazy" /></div>`).join('')}</div>` : ''}
                    </div>
                  </details>
                  ${feedbackWidgetHtml(h.id, `Part 4 · ${ch.title}`, `${h.code}: ${h.title}`, `Verdict: ${h.agreement} | ${h.short_outcome}`, 'hypotheses')}
                </article>`;
            }).join('')}
          </div>
        </div>
      </section>`;
  }).filter(Boolean).join('');

  document.getElementById('chaptersList').innerHTML = html || '<div class="card muted">No hypotheses match your current filters.</div>';
}

/* ---------- 5. LITERATURE & CIRCUIT KB ---------- */

let kbInitialized = false;
function showKbSub(sub) {
  document.querySelectorAll('#kbSubnav button').forEach(b => b.classList.toggle('active', b.dataset.sub === sub));
  document.querySelectorAll('.kb-sub').forEach(el => el.classList.toggle('active', el.id === 'kb-sub-' + sub));
}

function ensureKbRendered() {
  if (!KB || kbInitialized) return;
  kbInitialized = true;
  const c = KB.counts;
  document.getElementById('kbKpis').innerHTML = [
    { v: c.publications, l: 'Papers Included', d: `${c.anchor_papers} main anchor papers` },
    { v: c.behavior_interactions, l: 'Between-Behavior Links', d: 'Transitions, competition, shared hubs' },
    { v: c.shared_hubs, l: 'Shared Circuit Hubs', d: 'Neurons & genes spanning behaviors' },
    { v: c.definitions, l: 'Published Definitions', d: `${c.evidence_quotes} verbatim quotes` },
  ].map(x => `<div class="card kpi-card"><div class="kpi-val">${x.v}</div><div class="kpi-lbl">${x.l}</div><div class="kpi-detail">${x.d}</div></div>`).join('');

  document.getElementById('intType').innerHTML = '<option value="">All interaction types</option>' +
    KB.interaction_types.map(([t, n]) => `<option value="${esc(t)}">${esc(t)} (${n})</option>`).join('');
  const fams = [...new Set([...KB.interactions.map(x => x.source_family), ...KB.interactions.map(x => x.target_family), ...KB.definitions.map(x => x.behavior_family)])].sort();
  const famHtml = '<option value="">All behavior families</option>' + fams.map(f => `<option value="${esc(f)}">${esc(f)}</option>`).join('');
  document.getElementById('intFamily').innerHTML = famHtml;
  document.getElementById('defFamily').innerHTML = famHtml;

  renderKbInteractions();
  renderKbHubs();
  renderKbDefinitions();
  renderKbPublications();
}

function quoteHtml(qid) {
  const ev = EV_MAP[qid];
  if (!ev) return '';
  return `<div class="quote-box">&ldquo;${esc(ev.quote)}&rdquo;<div class="quote-meta">${esc(ev.cite)}${ev.section ? ' &middot; ' + esc(ev.section) : ''}${ev.figure ? ' &middot; ' + esc(ev.figure) : ''}</div></div>`;
}

function renderKbInteractions() {
  const q = (document.getElementById('intSearch').value || '').toLowerCase();
  const tp = document.getElementById('intType').value;
  const fam = document.getElementById('intFamily').value;
  const filtered = KB.interactions.filter(it => {
    if (tp && it.interaction_type !== tp) return false;
    if (fam && it.source_family !== fam && it.target_family !== fam) return false;
    if (q && !`${it.source_label} ${it.target_label} ${it.interaction_type} ${it.summary} ${it.mechanisms.join(' ')} ${it.cite}`.toLowerCase().includes(q)) return false;
    return true;
  });
  const limit = q || tp || fam ? 40 : 12;
  document.getElementById('intCountNote').textContent = `Showing ${Math.min(filtered.length, limit)} of ${filtered.length} between-behavior interactions (filter or search to view all).`;
  document.getElementById('kbInteractionsList').innerHTML = filtered.slice(0, limit).map(it => `
    <div class="card">
      <div class="card-head-row">
        <div class="chips"><span class="badge blue">${esc(it.source_label)}</span><strong>&rarr; ${esc(it.interaction_type)} &rarr;</strong><span class="badge blue">${esc(it.target_label)}</span><span class="badge">${esc(it.context)}</span></div>
        <button class="link-btn" onclick="openPaperModal('${esc(it.publication)}')">${esc(it.cite)}</button>
      </div>
      <p class="mt-8">${esc(it.summary)}</p>
      ${it.mechanisms.length ? `<div class="chips mt-8">${it.mechanisms.map(m => `<span class="badge ok">${esc(m)}</span>`).join('')}</div>` : ''}
      ${(it.evidence || []).slice(0, 1).map(quoteHtml).join('')}
      ${feedbackWidgetHtml(it.id, 'Part 5: Literature Interactions', `${it.source_label} -> ${it.target_label} (${it.cite})`, it.summary, 'literature')}
    </div>`).join('') || '<div class="card muted">No matching interactions.</div>';
}

function renderKbHubs() {
  const q = (document.getElementById('hubSearch').value || '').toLowerCase();
  const rows = KB.shared_hubs.filter(h => !q || `${h.name} ${h.kind} ${h.synonyms.join(' ')} ${h.behavior_families.join(' ')}`.toLowerCase().includes(q));
  document.getElementById('kbHubsTable').innerHTML = `
    <thead><tr><th>Entity</th><th>Kind</th><th>Behavior Families</th><th class="num">Links</th><th class="num">Papers</th><th>Database IDs</th></tr></thead>
    <tbody>${rows.slice(0, 40).map(h => `<tr>
      <td><strong>${esc(h.name)}</strong>${h.synonyms.length ? `<div class="muted" style="font-size:0.75rem;">${esc(h.synonyms.slice(0, 3).join(', '))}</div>` : ''}</td>
      <td>${esc(h.kind)}</td>
      <td><div class="chips">${h.behavior_families.map(f => `<span class="badge blue">${esc(f)}</span>`).join('')}</div></td>
      <td class="num">${h.n_interactions}</td>
      <td class="num">${h.n_publications}</td>
      <td class="mono">${[
        h.flybase ? `<a href="https://flybase.org/reports/${esc(h.flybase)}" target="_blank" rel="noopener">${esc(h.flybase)}</a>` : '',
        h.vfb ? `<a href="https://v2.virtualflybrain.org/org.geppetto.frontend/geppetto?id=${esc(h.vfb)}" target="_blank" rel="noopener">${esc(h.vfb)}</a>` : '',
      ].filter(Boolean).join(' · ') || '—'}</td>
    </tr>`).join('')}</tbody>`;
}

function renderKbDefinitions() {
  const q = (document.getElementById('defSearch').value || '').toLowerCase();
  const fam = document.getElementById('defFamily').value;
  const filtered = KB.definitions.filter(d => {
    if (fam && d.behavior_family !== fam) return false;
    if (q && !`${d.original_term} ${d.behavior_family} ${d.operational_definition} ${d.tool} ${d.cite}`.toLowerCase().includes(q)) return false;
    return true;
  });
  const limit = q || fam ? 40 : 12;
  document.getElementById('defCountNote').textContent = `Showing ${Math.min(filtered.length, limit)} of ${filtered.length} published operational definitions (filter or search to view all).`;
  document.getElementById('kbDefinitionsList').innerHTML = filtered.slice(0, limit).map(d => `
    <div class="card">
      <div class="card-head-row">
        <div class="chips"><strong>${esc(d.original_term)}</strong><span class="badge blue">${esc(d.behavior_family)}</span><span class="badge">${esc(d.tool)}</span></div>
        <button class="link-btn" onclick="openPaperModal('${esc(d.publication)}')">${esc(d.cite)}</button>
      </div>
      <p class="mt-8">${esc(d.operational_definition || 'Qualitative definition reported in text.')}</p>
      ${(d.evidence || []).slice(0, 1).map(quoteHtml).join('')}
      ${feedbackWidgetHtml(d.id, 'Part 5: Published Definitions', `${d.original_term} (${d.cite})`, d.operational_definition, 'literature')}
    </div>`).join('') || '<div class="card muted">No matching definitions.</div>';
}

function renderKbPublications() {
  const q = (document.getElementById('pubSearch').value || '').toLowerCase();
  const rows = KB.publications.filter(p => !q || `${p.title} ${p.authors.join(' ')} ${p.venue} ${p.behaviors.join(' ')} ${p.year}`.toLowerCase().includes(q));
  document.getElementById('kbPubsTable').innerHTML = `
    <thead><tr><th>Publication</th><th class="num">Year</th><th>Behaviors</th><th class="num">Links</th><th class="num">Quotes</th></tr></thead>
    <tbody>${rows.map(p => `<tr>
      <td>${p.anchor_paper ? '<span class="badge ok">Anchor</span> ' : ''}<button class="link-btn" style="font-weight:650;" onclick="openPaperModal('${esc(p.id)}')">${esc(p.title)}</button><div class="muted" style="font-size:0.78rem;">${esc(p.authors.slice(0, 4).join(', '))}${p.authors.length > 4 ? ' et al.' : ''} &middot; ${esc(p.venue)}</div></td>
      <td class="num">${esc(p.year || '')}</td>
      <td><div class="chips">${p.behaviors.slice(0, 5).map(b => `<span class="badge blue">${esc(b)}</span>`).join('')}</div></td>
      <td class="num">${p.n_interactions}</td>
      <td class="num">${p.n_evidence}</td>
    </tr>`).join('')}</tbody>`;
}

function openPaperModal(pubId) {
  const p = PUB_MAP[pubId];
  if (!p) return;
  document.getElementById('paperModalTitle').textContent = p.title;
  document.getElementById('paperModalMeta').innerHTML = `${esc(p.authors.join(', '))} &middot; ${esc(p.venue)} (${esc(p.year || '')}) ${p.url ? `&middot; <a href="${esc(p.url)}" target="_blank" rel="noopener">DOI / Publisher &nearr;</a>` : ''}`;
  const ints = KB.interactions.filter(x => x.publication === pubId);
  const claims = KB.claims.filter(x => x.publication === pubId);
  let html = '';
  if (ints.length) html += `<h3>Between-Behavior Interactions (${ints.length})</h3>` + ints.map(it => `<div class="media-card mb-12"><div class="chips"><span class="badge blue">${esc(it.source_label)}</span> &rarr; <strong>${esc(it.interaction_type)}</strong> &rarr; <span class="badge blue">${esc(it.target_label)}</span></div><p class="mt-8">${esc(it.summary)}</p>${(it.evidence || []).slice(0, 1).map(quoteHtml).join('')}</div>`).join('');
  if (claims.length) html += `<h3 class="mt-12">Extracted Claims (${claims.length})</h3>` + claims.map(c => `<div class="media-card mb-12"><div class="chips"><span class="badge ${c.origin === 'reported result' ? 'ok' : 'warn'}">${esc(c.origin)}</span></div><p class="mt-8">${esc(c.statement)}</p>${(c.evidence || []).slice(0, 1).map(quoteHtml).join('')}</div>`).join('');
  document.getElementById('paperModalBody').innerHTML = html || '<p class="muted">No extracted records.</p>';
  document.getElementById('paperModal').classList.add('open');
}
function closePaperModal() { document.getElementById('paperModal').classList.remove('open'); }

const STOP = new Set(['the','and','for','with','from','that','this','are','how','does','what','when','into','between','during','flies','fly','drosophila']);
function askPreset(q) { document.getElementById('kbAskInput').value = q; runKbAsk(); }
function runKbAsk() {
  const q = (document.getElementById('kbAskInput').value || '').trim();
  if (!q || !KB) return;
  const tokens = [...new Set((q.toLowerCase().match(/[a-z0-9]+/g) || []).filter(t => t.length > 1 && !STOP.has(t)))];
  const score = text => tokens.reduce((acc, t) => acc + ((text || '').toLowerCase().includes(t) ? (t.length >= 4 ? 2 : 1) : 0), 0);
  const topInts = KB.interactions.map(x => ({ x, s: score(`${x.source_label} ${x.target_label} ${x.interaction_type} ${x.summary} ${x.mechanisms.join(' ')}`) })).filter(a => a.s > 0).sort((a, b) => b.s - a.s).slice(0, 5).map(a => a.x);
  const topClaims = KB.claims.map(x => ({ x, s: score(`${x.statement} ${x.context} ${x.behaviors.join(' ')} ${x.entities.join(' ')}`) })).filter(a => a.s > 0).sort((a, b) => b.s - a.s).slice(0, 5).map(a => a.x);
  const topDefs = KB.definitions.map(x => ({ x, s: score(`${x.original_term} ${x.behavior_family} ${x.operational_definition} ${x.tool}`) })).filter(a => a.s > 0).sort((a, b) => b.s - a.s).slice(0, 4).map(a => a.x);
  let html = '';
  if (topInts.length) html += `<div class="card mb-16"><h3>Matching Between-Behavior Interactions</h3>` + topInts.map(it => `<div class="mb-12" style="padding-bottom:10px;border-bottom:1px solid var(--border);"><span class="badge blue">${esc(it.source_label)}</span> &rarr; <strong>${esc(it.interaction_type)}</strong> &rarr; <span class="badge blue">${esc(it.target_label)}</span> <button class="link-btn" onclick="openPaperModal('${esc(it.publication)}')">${esc(it.cite)}</button><p class="mt-8">${esc(it.summary)}</p>${(it.evidence || []).slice(0, 1).map(quoteHtml).join('')}</div>`).join('') + `</div>`;
  if (topClaims.length) html += `<div class="card mb-16"><h3>Matching Experimental Claims</h3>` + topClaims.map(c => `<div class="mb-12" style="padding-bottom:10px;border-bottom:1px solid var(--border);"><span class="badge ok">${esc(c.origin)}</span> <button class="link-btn" onclick="openPaperModal('${esc(c.publication)}')">${esc(c.cite)}</button><p class="mt-8">${esc(c.statement)}</p>${(c.evidence || []).slice(0, 1).map(quoteHtml).join('')}</div>`).join('') + `</div>`;
  if (topDefs.length) html += `<div class="card mb-16"><h3>Matching Published Definitions</h3>` + topDefs.map(d => `<div class="mb-12" style="padding-bottom:10px;border-bottom:1px solid var(--border);"><strong>${esc(d.original_term)}</strong> <span class="badge blue">${esc(d.behavior_family)}</span> (<button class="link-btn" onclick="openPaperModal('${esc(d.publication)}')">${esc(d.cite)}</button>): ${esc(d.operational_definition)}</div>`).join('') + `</div>`;
  document.getElementById('kbAskOutput').innerHTML = html || '<div class="card muted">No matching literature records found.</div>';
}

/* ---------- 6. FEEDBACK HUB ---------- */

function renderFeedbackHub() {
  document.getElementById('profName').value = profile.name || '';
  document.getElementById('profAffiliation').value = profile.affiliation || '';
  document.getElementById('profEmail').value = profile.email || '';
  const filter = document.getElementById('fbFilterDecision').value;
  const all = Object.values(reviews).sort((a, b) => (b.updated_at || '').localeCompare(a.updated_at || ''));
  const filtered = filter ? all.filter(x => x.decision === filter) : all;
  const counts = { approve: 0, revise: 0, flag: 0, general: 0 };
  all.forEach(x => { if (counts[x.decision] !== undefined) counts[x.decision]++; });
  document.getElementById('fbSummaryLine').textContent = all.length
    ? `${all.length} item(s) ready to share: ${counts.approve} approved · ${counts.revise} revisions · ${counts.flag} flags · ${counts.general} general notes.`
    : 'No items reviewed yet. Click Approve, Suggest Revision, or Flag Issue on any card across Parts 1–5.';
  document.getElementById('fbQueueCount').textContent = filtered.length;
  document.getElementById('fbQueueList').innerHTML = filtered.map(rv => {
    const badge = rv.decision === 'approve' ? '<span class="badge ok">Approved</span>'
      : rv.decision === 'revise' ? '<span class="badge warn">Suggest Revision</span>'
      : rv.decision === 'flag' ? '<span class="badge bad">Flagged Issue</span>'
      : '<span class="badge blue">General Suggestion</span>';
    return `
      <div class="media-card">
        <div class="card-head-row">
          <div class="chips">${badge}<strong>${esc(rv.title)}</strong><span class="badge">${esc(rv.section || 'Dashboard')}</span></div>
          <div class="fb-controls">
            ${rv.tab && rv.tab !== 'feedback' ? `<button class="btn sm" onclick="showTab('${esc(rv.tab)}')">Jump Back</button>` : ''}
            <button class="btn sm primary" onclick="openSingleGithubIssue('${esc(rv.id)}')">GitHub Issue &nearr;</button>
            <button class="btn sm" onclick="clearSingleReview('${esc(rv.id)}')">Remove</button>
          </div>
        </div>
        ${rv.tags?.length ? `<div class="chips mt-8">${rv.tags.map(t => `<span class="badge blue">${esc(t)}</span>`).join('')}</div>` : ''}
        ${rv.note ? `<p class="mt-8" style="margin-bottom:0;">${esc(rv.note)}</p>` : '<p class="muted mt-8" style="margin-bottom:0;">(No text comment added)</p>'}
      </div>`;
  }).join('') || '<div class="muted">No items match this filter.</div>';
}

/* ---------- BOOTSTRAP ---------- */

function renderAll() {
  renderOverview();
  initConceptFilters();
  renderConcepts();
  renderTransitions();
  renderRealVsModel();
  initHypotheses();
  updateFeedbackCounters();
}

async function init() {
  document.querySelectorAll('#mainNav button').forEach(btn => btn.addEventListener('click', () => showTab(btn.dataset.tab)));
  document.addEventListener('keydown', e => { if (e.key === 'Escape') { closeLightbox(); closePaperModal(); } });
  try {
    const [dashRes, kbRes] = await Promise.all([fetch('data/dashboard.json'), fetch('data/kb.json')]);
    if (!dashRes.ok) throw new Error(`HTTP ${dashRes.status} loading dashboard.json`);
    DATA = await dashRes.json();
    if (kbRes.ok) {
      KB = await kbRes.json();
      EV_MAP = Object.fromEntries(KB.evidence.map(e => [e.id, e]));
      PUB_MAP = Object.fromEntries(KB.publications.map(p => [p.id, p]));
    }
    FIG_MAP = Object.fromEntries(DATA.hypotheses.figures.map(f => [f.key, f]));
    HYP_MAP = Object.fromEntries(DATA.hypotheses.hypotheses.map(h => [h.code, h]));

    document.getElementById('loadingBanner').style.display = 'none';
    document.getElementById('footerMeta').textContent = `${DATA.meta.title} · Updated ${DATA.meta.generated_date} · Sanitized for public scientific review (zero licensed PDFs or raw passages).`;
    renderAll();

    const h = (location.hash || '').replace(/^#/, '');
    if (['overview','concepts','transitions','real_vs_model','hypotheses','literature','feedback'].includes(h)) showTab(h);
    else if (/^H\d{2}$/.test(h)) { showTab('hypotheses'); setTimeout(() => document.getElementById('card-' + h)?.scrollIntoView({ behavior: 'smooth' }), 80); }
  } catch (err) {
    document.getElementById('loadingBanner').innerHTML = `<strong>Could not load dashboard data:</strong> ${esc(err.message)}.`;
  }
}

init();
