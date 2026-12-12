/* Drosophila Social Behavior Scientific Dashboard & Feedback System */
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
let ITEM_META = {}; // id -> { section, title, context, tab }

let reviews = loadJson(STORAGE_KEY_REVIEWS, {});
let profile = loadJson(STORAGE_KEY_PROFILE, { name: '', affiliation: '', email: '' });

function loadJson(key, fallback) {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : fallback;
  } catch (_) {
    return fallback;
  }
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

function registerItem(id, meta) {
  ITEM_META[id] = meta;
}

function showTab(tabId) {
  document.querySelectorAll('#mainNav button').forEach(btn => {
    btn.classList.toggle('active', btn.dataset.tab === tabId);
  });
  document.querySelectorAll('section.tab').forEach(sec => {
    sec.classList.toggle('active', sec.id === 'tab-' + tabId);
  });
  if (tabId === 'feedback') renderFeedbackHub();
  if (tabId === 'literature' && KB) ensureKbRendered();
  window.scrollTo({ top: 0, behavior: 'smooth' });
}

function updateFeedbackCounters() {
  const n = Object.keys(reviews).length;
  const h = document.getElementById('hdrFeedbackCount');
  const b = document.getElementById('navFeedbackBadge');
  if (h) h.textContent = n;
  if (b) b.textContent = n;
}

/* ---------- Reusable Inline Scientist Feedback Widget ---------- */

function feedbackWidgetHtml(itemId, section, title, context, tab) {
  registerItem(itemId, { section, title, context, tab });
  const rv = reviews[itemId] || {};
  const dec = rv.decision || '';
  const safeId = itemId.replace(/[^a-zA-Z0-9_-]/g, '_');
  const tags = new Set(rv.tags || []);
  const statusLabel = dec === 'approve' ? '<span class="badge ok">Approved</span>'
    : dec === 'revise' ? '<span class="badge warn">Suggest Revision</span>'
    : dec === 'flag' ? '<span class="badge bad">Flagged Issue</span>'
    : '<span class="muted">Awaiting your review</span>';

  return `
    <div class="fb-bar" data-fb-id="${esc(itemId)}">
      <div class="fb-bar-row">
        <div class="fb-controls">
          <button class="btn sm ${dec === 'approve' ? 'ok-active' : ''}" onclick="setDecision('${esc(itemId)}','approve')">&#10003; Approve</button>
          <button class="btn sm ${dec === 'revise' ? 'warn-active' : ''}" onclick="setDecision('${esc(itemId)}','revise')">&#9998; Suggest Revision</button>
          <button class="btn sm ${dec === 'flag' ? 'bad-active' : ''}" onclick="setDecision('${esc(itemId)}','flag')">&#9873; Flag Issue</button>
          <button class="btn sm" onclick="toggleFbEditor('${safeId}')">${rv.note ? 'Edit Note' : '+ Add Note'}</button>
          <button class="btn sm" onclick="openSingleGithubIssue('${esc(itemId)}')" title="Open a pre-filled GitHub Issue for this item">GitHub Issue &nearr;</button>
        </div>
        <div id="fb-status-${safeId}">${statusLabel}</div>
      </div>
      <div id="fb-ed-${safeId}" class="fb-editor ${rv.note ? 'open' : ''}">
        <div class="chips mb-12">
          ${FEEDBACK_TAGS.map(t => `<button class="chip-btn ${tags.has(t) ? 'selected' : ''}" onclick="toggleFbTag('${esc(itemId)}','${esc(t)}',this)">${esc(t)}</button>`).join('')}
        </div>
        <textarea id="fb-note-${safeId}" rows="2" placeholder="Add scientific feedback, biological context, edge case, or suggested follow-up..." oninput="updateFbNote('${esc(itemId)}','${safeId}')">${esc(rv.note || '')}</textarea>
        <div class="toolbar mt-8" style="margin-bottom:0;">
          <button class="btn sm primary" onclick="openSingleGithubIssue('${esc(itemId)}')">Submit via Pre-Filled GitHub Issue &nearr;</button>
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
  if (!existing.decision && !existing.note && !(existing.tags || []).length) {
    delete reviews[itemId];
  } else {
    reviews[itemId] = existing;
  }
  saveReviews();
  refreshFeedbackWidget(itemId);
  if (existing.decision && existing.decision !== 'approve') {
    const safeId = itemId.replace(/[^a-zA-Z0-9_-]/g, '_');
    document.getElementById('fb-ed-' + safeId)?.classList.add('open');
  }
}

function toggleFbEditor(safeId) {
  document.getElementById('fb-ed-' + safeId)?.classList.toggle('open');
}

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
  if (!existing.decision && !existing.note.trim() && !(existing.tags || []).length) {
    delete reviews[itemId];
  } else {
    reviews[itemId] = existing;
  }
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

/* ---------- GitHub Issue & Multi-Format Feedback Export ---------- */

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
  if (profile.name || profile.affiliation) {
    lines.push(`- **Reviewer:** ${[profile.name, profile.affiliation].filter(Boolean).join(' — ')}`);
  }
  lines.push('', '### Scientist Comments', rv.note?.trim() ? rv.note.trim() : '_Please add your comment, threshold suggestion, or biological question here._');
  return lines.join('\n');
}

function openSingleGithubIssue(itemId) {
  const meta = ITEM_META[itemId] || { section: 'Dashboard', title: itemId };
  const rv = reviews[itemId] || {};
  const prefix = rv.decision === 'flag' ? '[Flag]' : rv.decision === 'revise' ? '[Revision]' : rv.decision === 'approve' ? '[Approved]' : '[Feedback]';
  const title = `${prefix} ${meta.title}`.slice(0, 120);
  const body = buildSingleIssueBody(itemId);
  const labels = ['scientist-feedback', ...(rv.decision ? [rv.decision] : [])].join(',');
  const url = `https://github.com/${GITHUB_REPO}/issues/new?title=${encodeURIComponent(title)}&labels=${encodeURIComponent(labels)}&body=${encodeURIComponent(body)}`;
  window.open(url, '_blank', 'noopener');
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
  if (!list.length) {
    lines.push('_No review items recorded yet._');
    return lines.join('\n');
  }
  for (const rv of list) {
    const badge = (rv.decision || 'note').toUpperCase();
    lines.push(`## [${badge}] ${rv.title} (\`${rv.id}\`)`);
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
  if (!list.length) {
    showToast('Add at least one review or general comment first.');
    return;
  }
  const md = buildMarkdownReport();
  const title = `[Scientist Review] ${list.length} item(s) — ${profile.name || 'Feedback Session'}`;
  const url = `https://github.com/${GITHUB_REPO}/issues/new?title=${encodeURIComponent(title)}&labels=scientist-feedback&body=${encodeURIComponent(md)}`;
  if (url.length > 7200) {
    navigator.clipboard?.writeText(md).catch(() => {});
    const shortUrl = `https://github.com/${GITHUB_REPO}/issues/new?title=${encodeURIComponent(title)}&labels=scientist-feedback&body=${encodeURIComponent('Feedback report copied to your clipboard — please paste here (Ctrl/Cmd+V).')}`;
    window.open(shortUrl, '_blank', 'noopener');
    showToast('Report was long, so full Markdown was copied to your clipboard — paste into the GitHub Issue!');
  } else {
    window.open(url, '_blank', 'noopener');
    showToast('Opened pre-filled GitHub Issue.');
  }
}

function copyFeedbackMarkdown() {
  const md = buildMarkdownReport();
  navigator.clipboard?.writeText(md).then(
    () => showToast('Markdown feedback report copied to clipboard.'),
    () => showToast('Could not access clipboard — use Download .md instead.')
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

function downloadFeedbackMarkdown() {
  downloadFile('scientist_feedback.md', buildMarkdownReport(), 'text/markdown;charset=utf-8');
  showToast('Downloaded scientist_feedback.md.');
}

function downloadFeedbackJson() {
  const payload = {
    schema: 'drosophila_social_feedback_v1',
    exported_at: new Date().toISOString(),
    reviewer: profile,
    items: Object.values(reviews),
  };
  downloadFile('scientist_feedback.json', JSON.stringify(payload, null, 2), 'application/json');
  showToast('Downloaded scientist_feedback.json.');
}

function openFeedbackEmail() {
  const subject = 'Scientific Feedback — Drosophila Social Behavior Dashboard';
  const body = buildMarkdownReport().slice(0, 1800);
  window.location.href = `mailto:${encodeURIComponent(CONTACT_EMAIL)}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
}

function clearAllFeedback() {
  if (!confirm('Clear all locally saved review decisions and notes?')) return;
  reviews = {};
  saveReviews();
  renderAll();
  renderFeedbackHub();
  showToast('Cleared local feedback session.');
}

function addGeneralFeedback() {
  const cat = document.getElementById('genFbCategory').value;
  const title = document.getElementById('genFbTitle').value.trim();
  const text = document.getElementById('genFbText').value.trim();
  if (!title && !text) {
    showToast('Please enter a title or comment before adding.');
    return;
  }
  const id = 'general:' + Date.now();
  reviews[id] = {
    id,
    section: 'General Study Feedback',
    title: title || cat,
    context: cat,
    tab: 'feedback',
    decision: 'general',
    tags: [cat],
    note: text,
    updated_at: new Date().toISOString(),
  };
  saveReviews();
  document.getElementById('genFbTitle').value = '';
  document.getElementById('genFbText').value = '';
  renderFeedbackHub();
  showToast('Added general feedback item to your queue.');
}

/* ---------- Media Helpers (Slow-Motion Video + Zoom Lightbox) ---------- */

function videoPlayerHtml(uid, mp4, panel, label, caption) {
  const hasVideo = Boolean(mp4);
  const hasPanel = Boolean(panel);
  return `
    <div class="media-card">
      <div class="media-bar">
        <strong style="font-size:0.86rem;">${esc(label)}</strong>
        <div class="speed-group">
          ${hasVideo ? `
            <span class="muted" style="font-size:0.75rem;">Speed:</span>
            <button class="speed-btn" onclick="setVideoSpeed('${uid}',0.25,this)">0.25x</button>
            <button class="speed-btn active" onclick="setVideoSpeed('${uid}',0.5,this)">0.5x</button>
            <button class="speed-btn" onclick="setVideoSpeed('${uid}',1.0,this)">1x</button>
          ` : ''}
          ${hasVideo && hasPanel ? `<button class="speed-btn" onclick="toggleVideoPanel('${uid}',this)">Show Trace Panel</button>` : ''}
        </div>
      </div>
      ${hasVideo ? `<video id="vid-${uid}" class="fly-video" src="${esc(mp4)}" controls loop muted playsinline preload="metadata" onloadedmetadata="this.playbackRate=0.5"></video>` : ''}
      ${hasPanel ? `<img id="pnl-${uid}" class="zoom-img" src="${esc(panel)}" alt="${esc(label)}" style="${hasVideo ? 'display:none;' : ''}" onclick="openLightbox('${esc(panel)}','${esc(label)}','${esc(caption || '')}')" loading="lazy" />` : ''}
      ${caption ? `<p class="muted mt-8" style="font-size:0.82rem;margin-bottom:0;">${esc(caption)}</p>` : ''}
    </div>`;
}

function setVideoSpeed(uid, rate, btn) {
  const v = document.getElementById('vid-' + uid);
  if (v) v.playbackRate = rate;
  btn.parentElement.querySelectorAll('.speed-btn').forEach(b => {
    if (b.textContent.endsWith('x')) b.classList.remove('active');
  });
  btn.classList.add('active');
}

function toggleVideoPanel(uid, btn) {
  const v = document.getElementById('vid-' + uid);
  const p = document.getElementById('pnl-' + uid);
  if (!v || !p) return;
  const showingPanel = p.style.display !== 'none';
  p.style.display = showingPanel ? 'none' : 'block';
  v.style.display = showingPanel ? 'block' : 'none';
  btn.textContent = showingPanel ? 'Show Trace Panel' : 'Show Video';
}

function openLightbox(src, title, caption) {
  document.getElementById('lightboxImg').src = src;
  document.getElementById('lightboxTitle').textContent = title || 'Figure';
  document.getElementById('lightboxCaption').textContent = caption || '';
  document.getElementById('lightboxModal').classList.add('open');
}

function closeLightbox() {
  document.getElementById('lightboxModal').classList.remove('open');
}

function openOverviewSheets() {
  const s = DATA.concepts.summary;
  if (s.overview_tuning_png) {
    openLightbox(s.overview_tuning_png, 'Cross-Concept Bout-Tuning Overview', 'Stage-by-stage yield and bout duration overview across all 15 behavioral channels.');
  } else if (s.overview_distribution_png) {
    openLightbox(s.overview_distribution_png, 'Combined Empirical Feature Distributions', 'Overview of kinematic feature distributions across experimental conditions.');
  }
}

/* ---------- 1. OVERVIEW ---------- */

function renderOverview() {
  const ov = DATA.overview;
  document.getElementById('siteTitle').textContent = DATA.meta.title;
  document.getElementById('siteSubtitle').textContent = DATA.meta.subtitle;

  document.getElementById('overviewKpis').innerHTML = ov.kpis.map(k => `
    <div class="card kpi-card">
      <div class="kpi-val">${esc(k.value)}</div>
      <div class="kpi-lbl">${esc(k.label)}</div>
      <div class="kpi-detail">${esc(k.detail)}</div>
    </div>`).join('');

  document.getElementById('feedbackGuideList').innerHTML = ov.feedback_guide.map(s => `<li>${esc(s)}</li>`).join('');

  document.getElementById('overviewHighlights').innerHTML = ov.highlights.map(h => `
    <div class="card highlight-card" onclick="showTab('${esc(h.tab)}')">
      <div>
        <span class="badge blue">${esc(h.tag)}</span>
        <h3 class="mt-8">${esc(h.title)}</h3>
        <p class="muted">${esc(h.text)}</p>
      </div>
      <div style="color:var(--accent);font-weight:650;font-size:0.84rem;">Explore section &rarr;</div>
    </div>`).join('');

  const models = DATA.hypotheses.models;
  document.getElementById('modelsTable').innerHTML = `
    <thead><tr><th>Model</th><th class="num">Params</th><th>Training Population &amp; Role</th></tr></thead>
    <tbody>${models.map(m => `<tr><td><strong>${esc(m.name)}</strong></td><td class="num">${esc(m.params)}</td><td><div>${esc(m.training_data)}</div><div class="muted">${esc(m.role)}</div></td></tr>`).join('')}</tbody>`;

  const si = DATA.hypotheses.sensory_interface;
  document.getElementById('sensoryBoundaryBox').innerHTML = `
    <div class="mb-12"><span class="badge blue">Backbone</span> <span style="font-size:0.86rem;">${esc(si.backbone)}</span></div>
    <div class="mb-12"><span class="badge blue">Output</span> <span style="font-size:0.86rem;">${esc(si.output)}</span></div>
    <strong style="font-size:0.86rem;color:var(--ok);">Available Sensory Inputs</strong>
    <ul class="boundary-list">${si.available_channels.map(x => `<li>${esc(x)}</li>`).join('')}</ul>
    <strong style="font-size:0.86rem;color:var(--bad);">Absent Modalities (Explicit Channel-Gap Diagnostics)</strong>
    <ul class="boundary-list">${si.absent_channels.map(x => `<li>${esc(x)}</li>`).join('')}</ul>`;
}

/* ---------- 2. BEHAVIOR DEFINITIONS & QC ---------- */

function initConceptFilters() {
  const domains = [...new Set(DATA.concepts.concepts.map(c => c.domain))];
  const sel = document.getElementById('conceptDomain');
  sel.innerHTML = '<option value="">All behavioral domains</option>' +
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
    if (q) {
      const hay = `${c.name} ${c.formula} ${c.literature} ${c.rationale} ${c.domain}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });

  const s = DATA.concepts.summary;
  document.getElementById('conceptSummaryChips').innerHTML = `
    <span class="badge blue">Showing ${filtered.length} of ${all.length} concepts</span>
    <span class="badge">${s.n_kinematic} kinematic + ${s.n_jaaba} JAABA</span>
    <span class="badge">${s.total_bouts.toLocaleString()} clean bouts across ${s.n_videos} videos</span>
    ${s.overview_distribution_png ? `<button class="chip-btn" onclick="openLightbox('${esc(s.overview_distribution_png)}','Combined Empirical Feature Distributions','Distribution overview across behavioral recordings.')">View Combined Feature Distributions</button>` : ''}
    ${s.overview_tuning_png ? `<button class="chip-btn" onclick="openLightbox('${esc(s.overview_tuning_png)}','Cross-Concept Bout-Tuning Overview','Raw runs to clean bouts yield across all 15 channels.')">View Bout-Tuning Overview</button>` : ''}`;

  document.getElementById('conceptsList').innerHTML = filtered.map(c => {
    const bt = c.bout_tuning;
    const medStr = bt.median_bout_duration_s != null ? `${bt.median_bout_duration_s} s median` : '';
    const clips = c.media.clips || [];
    const primaryClip = clips[0];
    const extraClips = clips.slice(1);
    const hasPlots = c.media.distribution_png || c.media.tuning_png || (c.media.extra_figs || []).length;

    return `
      <article class="card">
        <div class="card-head-row">
          <div>
            <h3>${esc(c.name)}</h3>
            <div class="chips mt-8">
              <span class="badge blue">${esc(c.domain)}</span>
              <span class="badge">${esc(c.kind)}</span>
              <span class="badge ok">${esc(c.qc_status)}</span>
              ${bt.total_bouts ? `<span class="badge">${bt.total_bouts.toLocaleString()} bouts (${esc(medStr)})</span>` : ''}
            </div>
          </div>
          <div class="muted" style="font-size:0.8rem;text-align:right;">
            <div><strong>Bout filter (${esc(bt.timescale)}):</strong></div>
            <div>min run ${esc(bt.min_raw_run_frames)} frames &middot; merge gap ${esc(bt.merge_gap_seconds)} s &middot; min bout ${esc(bt.min_bout_duration_seconds)} s</div>
          </div>
        </div>

        <div class="formula-box">${esc(c.formula)}</div>
        <p><strong>Literature provenance:</strong> ${esc(c.literature)}</p>
        <p><strong>Threshold &amp; QC rationale:</strong> ${esc(c.rationale)}</p>

        ${primaryClip ? `<div class="mt-12">${videoPlayerHtml('c_' + c.slug + '_0', primaryClip.mp4, primaryClip.panel, primaryClip.label, primaryClip.caption)}</div>` : ''}

        ${extraClips.length ? `
          <details class="fold">
            <summary>Additional QC &amp; Confounder Clips (${extraClips.length})</summary>
            <div class="two-col grid mt-12">
              ${extraClips.map((cl, i) => videoPlayerHtml(`c_${c.slug}_${i+1}`, cl.mp4, cl.panel, cl.label, cl.caption)).join('')}
            </div>
          </details>` : ''}

        ${hasPlots ? `
          <details class="fold">
            <summary>Empirical Feature Distributions &amp; 6-Panel Bout-Tuning Diagnostics</summary>
            <div class="two-col grid mt-12">
              ${c.media.distribution_png ? `<div class="fig-card"><strong style="font-size:0.84rem;">Stratified Feature Distributions</strong><img class="zoom-img" src="${esc(c.media.distribution_png)}" alt="${esc(c.name)} distributions" onclick="openLightbox('${esc(c.media.distribution_png)}','${esc(c.name)} — Feature Distributions','Empirical distributions with literature and selected thresholds marked.')" loading="lazy" /></div>` : ''}
              ${c.media.tuning_png ? `<div class="fig-card"><strong style="font-size:0.84rem;">3-Stage Bout-Tuning Sweep</strong><img class="zoom-img" src="${esc(c.media.tuning_png)}" alt="${esc(c.name)} bout tuning" onclick="openLightbox('${esc(c.media.tuning_png)}','${esc(c.name)} — Bout-Tuning Diagnostics','Run-length filter, inter-run gap merge sweep, duration cutoff, and condition breakdown.')" loading="lazy" /></div>` : ''}
              ${(c.media.extra_figs || []).map(ef => `<div class="fig-card"><strong style="font-size:0.84rem;">${esc(ef.label)}</strong><img class="zoom-img" src="${esc(ef.src)}" alt="${esc(ef.label)}" onclick="openLightbox('${esc(ef.src)}','${esc(c.name)} — ${esc(ef.label)}','')" loading="lazy" /></div>`).join('')}
            </div>
          </details>` : ''}

        ${feedbackWidgetHtml(c.id, 'Behavior Definitions & QC', c.name, `Formula: ${c.formula}`, 'concepts')}
      </article>`;
  }).join('') || '<div class="card muted">No concepts match the current filter.</div>';

  document.getElementById('partnerRulesList').innerHTML = DATA.concepts.partner_rules.map(pr => `
    <div class="media-card">
      <div class="card-head-row">
        <strong>${esc(pr.name)}</strong>
        <span class="badge">${esc(pr.provenance)}</span>
      </div>
      <div class="formula-box" style="margin:6px 0;">${esc(pr.formula)}</div>
      <p class="muted" style="margin:0;">${esc(pr.purpose)}</p>
      ${feedbackWidgetHtml('partner:' + pr.id, 'Partner Attribution Rules', pr.name, pr.formula, 'concepts')}
    </div>`).join('');
}

/* ---------- 3. REAL ETHOGRAMS & TRANSITIONS ---------- */

function renderTransitions() {
  const tr = DATA.transitions;
  document.getElementById('transitionHighlights').innerHTML = tr.highlights.map(h => `
    <div class="card">
      <h3 style="font-size:0.95rem;">${esc(h.title)}</h3>
      <p class="muted">${esc(h.detail)}</p>
      ${feedbackWidgetHtml(h.id, 'Real Ethograms & Transitions', h.title, h.detail, 'transitions')}
    </div>`).join('');

  const sel = document.getElementById('groupSelect');
  sel.innerHTML = tr.groups.map(g => `<option value="${esc(g.key)}">${esc(g.label)}</option>`).join('');
  renderTransitionGroup();

  document.getElementById('transitionFigures').innerHTML = tr.figures.map(f => `
    <div class="card fig-card">
      <strong>${esc(f.title)}</strong>
      <img class="zoom-img" src="${esc(f.src)}" alt="${esc(f.title)}" onclick="openLightbox('${esc(f.src)}','${esc(f.title)}','${esc(f.caption)}')" loading="lazy" />
      <p class="muted">${esc(f.caption)}</p>
      ${feedbackWidgetHtml(f.id, 'Real Ethogram Figures', f.title, f.caption, 'transitions')}
    </div>`).join('');

  document.getElementById('transitionClips').innerHTML = tr.qc_clips.map((cl, i) => `
    <div class="card">
      <div class="card-head-row mb-12">
        <strong>${esc(cl.title)}</strong>
        <span class="badge blue">${esc(cl.condition_label)}</span>
      </div>
      ${videoPlayerHtml('tr_' + i, cl.mp4, cl.panel, 'Real Trajectory Animation', cl.takeaway)}
      ${feedbackWidgetHtml(cl.id, 'Transition Visual QC', cl.title, cl.takeaway, 'transitions')}
    </div>`).join('');
}

function transitionPairsTable(title, col1, col2, rows) {
  if (!rows.length) return `<div class="muted">No enriched pairs above threshold.</div>`;
  return `
    <div>
      <h3 style="font-size:0.92rem;">${esc(title)}</h3>
      <div class="table-wrap">
        <table>
          <thead><tr><th>${esc(col1)}</th><th>${esc(col2)}</th><th class="num">Prob</th><th class="num">Lift</th><th class="num">Count</th></tr></thead>
          <tbody>${rows.map(r => `<tr>
            <td><strong>${esc(r.from)}</strong></td>
            <td>${esc(r.to)}</td>
            <td class="num">${r.prob_pct != null ? r.prob_pct + '%' : '—'}</td>
            <td class="num"><span class="badge ${r.lift >= 3 ? 'ok' : r.lift >= 1.8 ? 'blue' : ''}">${r.lift != null ? r.lift + 'x' : '—'}</span></td>
            <td class="num">${r.count.toLocaleString()}</td>
          </tr>`).join('')}</tbody>
        </table>
      </div>
    </div>`;
}

function renderTransitionGroup() {
  const key = document.getElementById('groupSelect').value;
  const grp = DATA.transitions.groups.find(g => g.key === key) || DATA.transitions.groups[0];
  if (!grp) return;
  document.getElementById('groupMeta').textContent = `${grp.fly_minutes.toLocaleString()} fly-minutes (${grp.valid_fly_frames.toLocaleString()} frames)`;

  document.getElementById('groupDetailArea').innerHTML = `
    <div class="table-wrap mb-16">
      <table>
        <thead><tr><th>Behavior Channel</th><th class="num">Occupancy (%)</th><th class="num">Bouts / min</th><th class="num">Mean Bout Dur (s)</th><th class="num">Total Bouts</th></tr></thead>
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
      ${transitionPairsTable('Top Within-Actor Transitions (<= 1.0 s)', 'From Behavior', 'Next Behavior', grp.top_actor_transitions)}
      ${transitionPairsTable('Top Partner Triggers of Actor Onset', 'Partner Behavior', 'Actor Onset', grp.top_dyadic_triggers)}
      ${transitionPairsTable('Top Partner Responses to Actor Bout', 'Actor Behavior', 'Partner Response', grp.top_dyadic_responses)}
    </div>`;
}

/* ---------- 4. REAL VS. MODEL ROLLOUTS ---------- */

function renderRealVsModel() {
  const rvm = DATA.real_vs_model;

  document.getElementById('rvmCorrTable').innerHTML = `
    <thead><tr><th>Behavior</th><th class="num">Real Mean</th><th class="num">Model Mean</th><th class="num">MAE (pp)</th><th class="num">Pearson r</th></tr></thead>
    <tbody>${rvm.correlations.map(r => `<tr>
      <td><strong>${esc(r.metric)}</strong></td>
      <td class="num">${r.real_mean_pct.toFixed(1)}%</td>
      <td class="num">${r.model_mean_pct.toFixed(1)}%</td>
      <td class="num">${r.mae_pp.toFixed(1)}</td>
      <td class="num">${r.pearson_r != null ? `<span class="badge ${r.pearson_r >= 0.7 ? 'ok' : r.pearson_r >= 0.4 ? 'warn' : 'bad'}">${r.pearson_r.toFixed(2)}</span>` : '<span class="badge bad">N/A (0% model)</span>'}</td>
    </tr>`).join('')}</tbody>`;

  document.getElementById('rvmKinTable').innerHTML = `
    <thead><tr><th>Kinematic Feature</th><th class="num">Real (25 / 50 / 75%)</th><th class="num">Model (25 / 50 / 75%)</th></tr></thead>
    <tbody>${rvm.kinematics.map(k => `<tr>
      <td><strong>${esc(k.feature)}</strong></td>
      <td class="num">${k.real_p25_p50_p75.join(' / ')}</td>
      <td class="num">${k.model_p25_p50_p75.join(' / ')}</td>
    </tr>`).join('')}</tbody>`;

  document.getElementById('sbsClipsList').innerHTML = rvm.side_by_side.map((ex, i) => `
    <article class="card">
      <div class="card-head-row mb-12">
        <div>
          <h3>${esc(ex.title)}</h3>
          <div class="chips mt-8">
            <span class="badge blue">${esc(ex.stratum)}</span>
            <span class="badge">${esc(ex.experimental_line)}</span>
          </div>
        </div>
      </div>
      ${videoPlayerHtml('sbs_' + i, ex.mp4, ex.panel, 'Synchronized Side-by-Side Comparison (Left: Real Fly · Right: Model Rollout)', ex.takeaway)}
      ${feedbackWidgetHtml(ex.id, 'Real vs. Model Side-by-Side', ex.title, ex.takeaway, 'real_vs_model')}
    </article>`).join('');

  // Populate interactive paired effect explorer.
  const expSel = document.getElementById('rvmExpSelect');
  expSel.innerHTML = rvm.experiments.map(e => `<option value="${esc(e.key)}">${esc(e.label)}</option>`).join('');
  onRvmExpChange();

  document.getElementById('rvmFigures').innerHTML = rvm.figures.map(f => `
    <div class="card fig-card">
      <strong>${esc(f.title)}</strong>
      <img class="zoom-img" src="${esc(f.src)}" alt="${esc(f.title)}" onclick="openLightbox('${esc(f.src)}','${esc(f.title)}','${esc(f.caption)}')" loading="lazy" />
      <p class="muted">${esc(f.caption)}</p>
      ${feedbackWidgetHtml(f.id, 'Real vs. Model Figures', f.title, f.caption, 'real_vs_model')}
    </div>`).join('');

  document.getElementById('rvmInterventionClips').innerHTML = rvm.intervention_clips.map((cl, i) => `
    <div class="card">
      <h3 style="font-size:0.95rem;">${esc(cl.title)}</h3>
      ${videoPlayerHtml('intclip_' + i, cl.mp4, cl.panel, 'Closed-Loop Rollout Clip', cl.takeaway)}
      ${feedbackWidgetHtml(cl.id, 'Counterfactual Rollout QC', cl.title, cl.takeaway, 'real_vs_model')}
    </div>`).join('');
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
  const firstStratum = mod.strata[0];
  const cfOpts = (firstStratum?.counterfactuals || []).map(cf => `<option value="cf:${esc(cf.condition_key)}">Counterfactual: ${esc(cf.condition_label)} vs Baseline</option>`).join('');
  modeSel.innerHTML = `<option value="vs_real">Model Baseline vs. Real Fly</option>` + cfOpts;
  modeSel.value = 'vs_real';
  renderRvmEffects();
}

function ciBarHtml(deltaPp) {
  const clamped = Math.max(-40, Math.min(40, deltaPp));
  const widthPct = Math.abs(clamped) / 40 * 50;
  const leftPct = clamped >= 0 ? 50 : 50 - widthPct;
  const cls = clamped >= 0 ? 'pos' : 'neg';
  return `<span class="ci-bar-wrap"><span class="ci-bar-track"><span class="ci-bar-zero"></span><span class="ci-bar-fill ${cls}" style="left:${leftPct.toFixed(1)}%;width:${widthPct.toFixed(1)}%;"></span></span></span>`;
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

  let rows = [];
  let colA = 'Real (%)';
  let colB = 'Model (%)';
  let deltaCol = 'Model - Real (pp)';
  if (mode === 'vs_real') {
    rows = str.baseline_vs_real;
  } else {
    const cfKey = mode.replace(/^cf:/, '');
    const cf = str.counterfactuals.find(c => c.condition_key === cfKey);
    rows = cf?.rows || [];
    colA = 'Baseline (%)';
    colB = 'Intervened (%)';
    deltaCol = 'Shift vs Baseline (pp)';
  }

  document.getElementById('rvmEffectsTable').innerHTML = `
    <div class="table-wrap">
      <table>
        <thead><tr><th>Behavior</th><th class="num">${colA}</th><th class="num">${colB}</th><th class="num">${deltaCol}</th><th class="num">95% Bootstrap CI</th><th>Effect</th></tr></thead>
        <tbody>${rows.map(r => {
          const valA = mode === 'vs_real' ? r.real_pct : r.baseline_pct;
          const valB = mode === 'vs_real' ? r.model_pct : r.intervened_pct;
          const sig = (r.ci_lo_pp > 0 || r.ci_hi_pp < 0);
          const sign = r.delta_pp > 0 ? '+' : '';
          return `<tr>
            <td><strong>${esc(r.behavior)}</strong></td>
            <td class="num">${valA != null ? valA.toFixed(1) + '%' : '—'}</td>
            <td class="num">${valB != null ? valB.toFixed(1) + '%' : '—'}</td>
            <td class="num"><span class="badge ${sig ? (r.delta_pp > 0 ? 'ok' : 'bad') : ''}">${sign}${r.delta_pp.toFixed(1)} pp</span></td>
            <td class="num mono">[${r.ci_lo_pp >= 0 ? '+' : ''}${r.ci_lo_pp.toFixed(1)}, ${r.ci_hi_pp >= 0 ? '+' : ''}${r.ci_hi_pp.toFixed(1)}]</td>
            <td>${ciBarHtml(r.delta_pp)}</td>
          </tr>`;
        }).join('')}</tbody>
      </table>
    </div>`;
}

/* ---------- 5. 20 HYPOTHESES & MECHANISMS ---------- */

function verdictBadge(agree) {
  if (agree === 'agrees') return '<span class="badge ok">Agrees</span>';
  if (agree === 'partial') return '<span class="badge warn">Partial</span>';
  if (agree === 'disagrees') return '<span class="badge bad">Disagrees</span>';
  return `<span class="badge">${esc(agree)}</span>`;
}

function initHypotheses() {
  const hyps = DATA.hypotheses.hypotheses;
  const cats = [...new Set(hyps.map(h => h.category))];
  document.getElementById('hypCategory').innerHTML = '<option value="">All categories</option>' +
    cats.map(c => `<option value="${esc(c)}">${esc(c)}</option>`).join('');

  const s = DATA.hypotheses.summary;
  document.getElementById('hypScorecardChips').innerHTML = `
    <span class="badge dark">All ${s.total} Hypotheses Tested</span>
    <span class="badge ok">${s.verdicts.agrees} Agrees</span>
    <span class="badge warn">${s.verdicts.partial} Partial</span>
    <span class="badge bad">${s.verdicts.disagrees} Disagrees</span>
    <span class="badge blue">${s.reachability.yes} Reachable &middot; ${s.reachability.partial} Partial &middot; ${s.reachability.no} Channel Gap</span>`;

  document.getElementById('hypJumpBar').innerHTML = hyps.map(h => {
    const cls = h.agreement === 'agrees' ? 'ok' : h.agreement === 'partial' ? 'warn' : 'bad';
    return `<a class="jump-pill ${cls}" href="#card-${esc(h.code)}">${esc(h.code)}</a>`;
  }).join('');

  renderHypotheses();

  document.getElementById('refinedTable').innerHTML = `
    <thead><tr><th>Topic</th><th>Earlier Single-Behavior Observation</th><th>Multi-Behavior Mechanistic Resolution</th></tr></thead>
    <tbody>${DATA.hypotheses.refined_chasing_insights.map(r => `<tr>
      <td><strong>${esc(r.topic)}</strong></td>
      <td class="muted">${esc(r.prior_finding)}</td>
      <td>${esc(r.refinement)}</td>
    </tr>`).join('')}</tbody>`;

  document.getElementById('studyFiguresGrid').innerHTML = DATA.hypotheses.figures.map(f => `
    <div class="card fig-card">
      <div class="card-head-row">
        <strong>${esc(f.title)}</strong>
        <div class="chips">${f.hypotheses.map(h => `<span class="badge blue">${esc(h)}</span>`).join('')}</div>
      </div>
      <img class="zoom-img" src="${esc(f.src)}" alt="${esc(f.title)}" onclick="openLightbox('${esc(f.src)}','${esc(f.title)}','${esc(f.caption)}')" loading="lazy" />
      <p class="muted">${esc(f.caption)}</p>
      ${feedbackWidgetHtml(f.id, 'Mechanistic Figures', f.title, f.caption, 'hypotheses')}
    </div>`).join('');

  document.getElementById('cohortQcGrid').innerHTML = DATA.hypotheses.cohort_qc.map(c => `
    <div class="card fig-card">
      <div class="card-head-row">
        <strong>${esc(c.title)}</strong>
        <div class="chips">
          <span class="badge">${c.n_events} events / ${c.n_videos} videos</span>
          <span class="badge ${c.verdict.includes('caveat') ? 'warn' : 'ok'}">${esc(c.verdict)}</span>
        </div>
      </div>
      <img class="zoom-img" src="${esc(c.src)}" alt="${esc(c.title)}" onclick="openLightbox('${esc(c.src)}','${esc(c.title)}','${esc(c.caveat)}')" loading="lazy" />
      <p class="muted"><strong>Visual QC Audit Note:</strong> ${esc(c.caveat)}</p>
      ${feedbackWidgetHtml(c.id, 'Cohort Quality Control', c.title, c.caveat, 'hypotheses')}
    </div>`).join('');
}

function renderHypotheses() {
  const q = (document.getElementById('hypSearch').value || '').toLowerCase();
  const cat = document.getElementById('hypCategory').value;
  const verd = document.getElementById('hypVerdict').value;
  const reach = document.getElementById('hypReach').value;

  const filtered = DATA.hypotheses.hypotheses.filter(h => {
    if (cat && h.category !== cat) return false;
    if (verd && h.agreement !== verd) return false;
    if (reach && h.reachable !== reach) return false;
    if (q) {
      const hay = `${h.code} ${h.title} ${h.fly_finding} ${h.model_result} ${h.behaviors.join(' ')}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });

  document.getElementById('hypothesesList').innerHTML = filtered.map(h => {
    const figs = (h.linked_figures || []).map(fid => FIG_MAP[fid]).filter(Boolean);
    return `
      <article class="card" id="card-${esc(h.code)}">
        <div class="card-head-row">
          <div>
            <div class="chips mb-12">
              <span class="badge dark">${esc(h.code)}</span>
              <span class="badge blue">${esc(h.category)}</span>
              ${verdictBadge(h.agreement)}
              <span class="badge ${h.reachable === 'yes' ? 'ok' : h.reachable === 'no' ? 'bad' : 'warn'}">Reachable: ${esc(h.reachable)}</span>
            </div>
            <h3>${esc(h.title)}</h3>
          </div>
        </div>

        <p><strong>Biological Finding in Flies:</strong> ${esc(h.fly_finding)}</p>
        <p class="muted"><strong>Sensory Reachability:</strong> ${esc(h.reachable_reason)}</p>
        <div class="quote-box"><strong>Verified Model Outcome:</strong> ${esc(h.model_result)}</div>

        <details class="fold">
          <summary>Experimental Protocol, Controls, Models &amp; Linked Figures (${figs.length})</summary>
          <div class="mt-12">
            <p><strong>Intervention Design:</strong> ${esc(h.input_edit)}</p>
            <p><strong>Expected in Flies:</strong> ${esc(h.expected_in_flies)}</p>
            <p><strong>Models Audited:</strong> ${h.models_tested.map(m => `<span class="badge">${esc(m)}</span>`).join(' ')}</p>
            ${h.controls.length ? `<p><strong>Matched Controls:</strong> ${esc(h.controls.join(' · '))}</p>` : ''}
            ${figs.length ? `
              <div class="two-col grid mt-12">
                ${figs.map(f => `<div class="fig-card"><strong style="font-size:0.84rem;">${esc(f.title)}</strong><img class="zoom-img" src="${esc(f.src)}" alt="${esc(f.title)}" onclick="openLightbox('${esc(f.src)}','${esc(f.title)}','${esc(f.caption)}')" loading="lazy" /></div>`).join('')}
              </div>` : ''}
          </div>
        </details>

        ${feedbackWidgetHtml(h.id, '20 Social Hypotheses', `${h.code}: ${h.title}`, `Verdict: ${h.agreement} | Reachable: ${h.reachable}`, 'hypotheses')}
      </article>`;
  }).join('') || '<div class="card muted">No hypotheses match your current filters.</div>';
}

/* ---------- 6. LITERATURE & CIRCUIT KB ---------- */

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
    { v: c.publications, l: 'Curated Publications', d: `${c.anchor_papers} anchor papers` },
    { v: c.behavior_interactions, l: 'Inter-Behavior Links', d: 'Transitions, gating, competition, shared hubs' },
    { v: c.shared_hubs, l: 'Shared Neural & Genetic Hubs', d: 'Cross-behavior circuits & genes' },
    { v: c.definitions, l: 'Operational Definitions', d: `${c.evidence_quotes} verified verbatim quotes` },
  ].map(x => `<div class="card kpi-card"><div class="kpi-val">${x.v}</div><div class="kpi-lbl">${x.l}</div><div class="kpi-detail">${x.d}</div></div>`).join('');

  // Filters
  const itSel = document.getElementById('intType');
  itSel.innerHTML = '<option value="">All interaction types</option>' +
    KB.interaction_types.map(([t, n]) => `<option value="${esc(t)}">${esc(t)} (${n})</option>`).join('');

  const fams = [...new Set([
    ...KB.interactions.map(x => x.source_family),
    ...KB.interactions.map(x => x.target_family),
    ...KB.definitions.map(x => x.behavior_family),
  ])].sort();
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
    if (q) {
      const hay = `${it.source_label} ${it.target_label} ${it.interaction_type} ${it.summary} ${it.mechanisms.join(' ')} ${it.cite}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });
  document.getElementById('intCountNote').textContent = `Showing ${Math.min(filtered.length, 40)} of ${filtered.length} matching between-behavior interactions.`;
  document.getElementById('kbInteractionsList').innerHTML = filtered.slice(0, 40).map(it => `
    <div class="card">
      <div class="card-head-row">
        <div class="chips">
          <span class="badge blue">${esc(it.source_label)}</span>
          <strong>&rarr; ${esc(it.interaction_type)} &rarr;</strong>
          <span class="badge blue">${esc(it.target_label)}</span>
          <span class="badge">${esc(it.context)}</span>
        </div>
        <button class="link-btn" onclick="openPaperModal('${esc(it.publication)}')">${esc(it.cite)}</button>
      </div>
      <p class="mt-8">${esc(it.summary)}</p>
      ${it.quantitative_detail ? `<p class="muted"><strong>Quantitative detail:</strong> ${esc(it.quantitative_detail)}</p>` : ''}
      ${it.mechanisms.length ? `<div class="chips mt-8">${it.mechanisms.map(m => `<span class="badge ok">${esc(m)}</span>`).join('')}</div>` : ''}
      ${(it.evidence || []).slice(0, 1).map(quoteHtml).join('')}
      ${feedbackWidgetHtml(it.id, 'Literature Between-Behavior Interactions', `${it.source_label} -> ${it.target_label} (${it.cite})`, it.summary, 'literature')}
    </div>`).join('') || '<div class="card muted">No interactions match your filters.</div>';
}

function renderKbHubs() {
  const q = (document.getElementById('hubSearch').value || '').toLowerCase();
  const rows = KB.shared_hubs.filter(h => {
    if (!q) return true;
    return `${h.name} ${h.kind} ${h.synonyms.join(' ')} ${h.behavior_families.join(' ')}`.toLowerCase().includes(q);
  });
  document.getElementById('kbHubsTable').innerHTML = `
    <thead><tr><th>Entity</th><th>Kind</th><th>Behavior Families Spanned</th><th class="num">Links</th><th class="num">Papers</th><th>External IDs</th></tr></thead>
    <tbody>${rows.slice(0, 50).map(h => `<tr>
      <td><strong>${esc(h.name)}</strong>${h.synonyms.length ? `<div class="muted" style="font-size:0.76rem;">${esc(h.synonyms.slice(0, 3).join(', '))}</div>` : ''}</td>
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
    if (q) {
      const hay = `${d.original_term} ${d.behavior_family} ${d.operational_definition} ${d.tool} ${d.cite}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });
  document.getElementById('defCountNote').textContent = `Showing ${Math.min(filtered.length, 40)} of ${filtered.length} published operational definitions.`;
  document.getElementById('kbDefinitionsList').innerHTML = filtered.slice(0, 40).map(d => `
    <div class="card">
      <div class="card-head-row">
        <div class="chips">
          <strong>${esc(d.original_term)}</strong>
          <span class="badge blue">${esc(d.behavior_family)}</span>
          <span class="badge">${esc(d.tool)}</span>
          <span class="badge">${esc(d.context)}</span>
        </div>
        <button class="link-btn" onclick="openPaperModal('${esc(d.publication)}')">${esc(d.cite)}</button>
      </div>
      <p class="mt-8">${esc(d.operational_definition || 'Qualitative definition reported in text.')}</p>
      ${(d.evidence || []).slice(0, 1).map(quoteHtml).join('')}
      ${feedbackWidgetHtml(d.id, 'Literature Definitions', `${d.original_term} (${d.cite})`, d.operational_definition, 'literature')}
    </div>`).join('') || '<div class="card muted">No definitions match your filter.</div>';
}

function renderKbPublications() {
  const q = (document.getElementById('pubSearch').value || '').toLowerCase();
  const rows = KB.publications.filter(p => {
    if (!q) return true;
    return `${p.title} ${p.authors.join(' ')} ${p.venue} ${p.behaviors.join(' ')} ${p.year}`.toLowerCase().includes(q);
  });
  document.getElementById('kbPubsTable').innerHTML = `
    <thead><tr><th>Publication</th><th class="num">Year</th><th>Behaviors</th><th class="num">Interactions</th><th class="num">Quotes</th></tr></thead>
    <tbody>${rows.map(p => `<tr>
      <td>
        ${p.anchor_paper ? '<span class="badge ok">Anchor</span> ' : ''}
        <button class="link-btn" style="font-weight:650;" onclick="openPaperModal('${esc(p.id)}')">${esc(p.title)}</button>
        <div class="muted" style="font-size:0.78rem;">${esc(p.authors.slice(0, 4).join(', '))}${p.authors.length > 4 ? ' et al.' : ''} &middot; ${esc(p.venue)}</div>
      </td>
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
  const defs = KB.definitions.filter(x => x.publication === pubId);

  let html = '';
  if (ints.length) {
    html += `<h3>Between-Behavior Interactions (${ints.length})</h3>` + ints.map(it => `
      <div class="media-card mb-12">
        <div class="chips"><span class="badge blue">${esc(it.source_label)}</span> &rarr; <strong>${esc(it.interaction_type)}</strong> &rarr; <span class="badge blue">${esc(it.target_label)}</span></div>
        <p class="mt-8">${esc(it.summary)}</p>
        ${(it.evidence || []).slice(0, 1).map(quoteHtml).join('')}
      </div>`).join('');
  }
  if (claims.length) {
    html += `<h3 class="mt-12">Extracted Claims (${claims.length})</h3>` + claims.map(c => `
      <div class="media-card mb-12">
        <div class="chips"><span class="badge ${c.origin === 'reported result' ? 'ok' : 'warn'}">${esc(c.origin)}</span> <span class="badge">${esc(c.context)}</span></div>
        <p class="mt-8">${esc(c.statement)}</p>
        ${(c.evidence || []).slice(0, 1).map(quoteHtml).join('')}
      </div>`).join('');
  }
  if (defs.length) {
    html += `<h3 class="mt-12">Operational Definitions (${defs.length})</h3>` + defs.map(d => `
      <div class="media-card mb-12">
        <strong>${esc(d.original_term)}</strong> <span class="badge blue">${esc(d.behavior_family)}</span>
        <p class="mt-8">${esc(d.operational_definition || '—')}</p>
      </div>`).join('');
  }
  document.getElementById('paperModalBody').innerHTML = html || '<p class="muted">No extracted records for this publication.</p>';
  document.getElementById('paperModal').classList.add('open');
}

function closePaperModal() {
  document.getElementById('paperModal').classList.remove('open');
}

const STOP = new Set(['the','and','for','with','from','that','this','are','how','does','what','when','into','between','during','flies','fly','drosophila']);
function askPreset(q) {
  document.getElementById('kbAskInput').value = q;
  runKbAsk();
}
function runKbAsk() {
  const q = (document.getElementById('kbAskInput').value || '').trim();
  if (!q || !KB) return;
  const tokens = [...new Set((q.toLowerCase().match(/[a-z0-9]+/g) || []).filter(t => t.length > 1 && !STOP.has(t)))];
  const score = text => {
    const hay = (text || '').toLowerCase();
    return tokens.reduce((acc, t) => acc + (hay.includes(t) ? (t.length >= 4 ? 2 : 1) : 0), 0);
  };

  const topInts = KB.interactions.map(x => ({ x, s: score(`${x.source_label} ${x.target_label} ${x.interaction_type} ${x.summary} ${x.mechanisms.join(' ')}`) }))
    .filter(a => a.s > 0).sort((a, b) => b.s - a.s).slice(0, 6).map(a => a.x);
  const topClaims = KB.claims.map(x => ({ x, s: score(`${x.statement} ${x.context} ${x.behaviors.join(' ')} ${x.entities.join(' ')}`) }))
    .filter(a => a.s > 0).sort((a, b) => b.s - a.s).slice(0, 6).map(a => a.x);
  const topDefs = KB.definitions.map(x => ({ x, s: score(`${x.original_term} ${x.behavior_family} ${x.operational_definition} ${x.tool}`) }))
    .filter(a => a.s > 0).sort((a, b) => b.s - a.s).slice(0, 5).map(a => a.x);

  let html = '';
  if (topInts.length) {
    html += `<div class="card mb-16"><h3>Matching Between-Behavior Interactions</h3>` + topInts.map(it => `
      <div class="mb-12" style="padding-bottom:10px;border-bottom:1px solid var(--border);">
        <span class="badge blue">${esc(it.source_label)}</span> &rarr; <strong>${esc(it.interaction_type)}</strong> &rarr; <span class="badge blue">${esc(it.target_label)}</span>
        <button class="link-btn" style="margin-left:8px;" onclick="openPaperModal('${esc(it.publication)}')">${esc(it.cite)}</button>
        <p class="mt-8">${esc(it.summary)}</p>
        ${(it.evidence || []).slice(0, 1).map(quoteHtml).join('')}
      </div>`).join('') + `</div>`;
  }
  if (topClaims.length) {
    html += `<div class="card mb-16"><h3>Matching Experimental Claims</h3>` + topClaims.map(c => `
      <div class="mb-12" style="padding-bottom:10px;border-bottom:1px solid var(--border);">
        <span class="badge ok">${esc(c.origin)}</span> <button class="link-btn" onclick="openPaperModal('${esc(c.publication)}')">${esc(c.cite)}</button>
        <p class="mt-8">${esc(c.statement)}</p>
        ${(c.evidence || []).slice(0, 1).map(quoteHtml).join('')}
      </div>`).join('') + `</div>`;
  }
  if (topDefs.length) {
    html += `<div class="card mb-16"><h3>Matching Operational Definitions</h3>` + topDefs.map(d => `
      <div class="mb-12" style="padding-bottom:10px;border-bottom:1px solid var(--border);">
        <strong>${esc(d.original_term)}</strong> <span class="badge blue">${esc(d.behavior_family)}</span> (<button class="link-btn" onclick="openPaperModal('${esc(d.publication)}')">${esc(d.cite)}</button>): ${esc(d.operational_definition)}
      </div>`).join('') + `</div>`;
  }
  document.getElementById('kbAskOutput').innerHTML = html || '<div class="card muted">No matching literature records found for those terms.</div>';
}

/* ---------- 7. FEEDBACK HUB ---------- */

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
    ? `${all.length} item(s) in your review queue: ${counts.approve} approved · ${counts.revise} revision suggestions · ${counts.flag} flagged issues · ${counts.general} general notes.`
    : 'No items reviewed yet. Click Approve, Suggest Revision, or Flag Issue on any card across the dashboard.';
  document.getElementById('fbQueueCount').textContent = filtered.length;

  document.getElementById('fbQueueList').innerHTML = filtered.map(rv => {
    const badge = rv.decision === 'approve' ? '<span class="badge ok">Approved</span>'
      : rv.decision === 'revise' ? '<span class="badge warn">Suggest Revision</span>'
      : rv.decision === 'flag' ? '<span class="badge bad">Flagged Issue</span>'
      : '<span class="badge blue">General Feedback</span>';
    return `
      <div class="media-card">
        <div class="card-head-row">
          <div class="chips">
            ${badge}
            <strong>${esc(rv.title)}</strong>
            <span class="badge">${esc(rv.section || 'Dashboard')}</span>
          </div>
          <div class="fb-controls">
            ${rv.tab && rv.tab !== 'feedback' ? `<button class="btn sm" onclick="showTab('${esc(rv.tab)}')">Jump to Section</button>` : ''}
            <button class="btn sm primary" onclick="openSingleGithubIssue('${esc(rv.id)}')">GitHub Issue &nearr;</button>
            <button class="btn sm" onclick="clearSingleReview('${esc(rv.id)}')">Remove</button>
          </div>
        </div>
        ${rv.tags?.length ? `<div class="chips mt-8">${rv.tags.map(t => `<span class="badge blue">${esc(t)}</span>`).join('')}</div>` : ''}
        ${rv.note ? `<p class="mt-8" style="margin-bottom:0;">${esc(rv.note)}</p>` : '<p class="muted mt-8" style="margin-bottom:0;">(No text comment added)</p>'}
      </div>`;
  }).join('') || '<div class="muted">No feedback items match this filter.</div>';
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
  document.querySelectorAll('#mainNav button').forEach(btn => {
    btn.addEventListener('click', () => showTab(btn.dataset.tab));
  });
  document.addEventListener('keydown', e => {
    if (e.key === 'Escape') {
      closeLightbox();
      closePaperModal();
    }
  });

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

    document.getElementById('loadingBanner').style.display = 'none';
    document.getElementById('footerMeta').textContent = `${DATA.meta.title} · Updated ${DATA.meta.generated_date} · All media & quantitative tables sanitized for public scientific review (zero raw passages or licensed PDFs).`;

    renderAll();

    // Optional deep-link hash support (#concepts, #hypotheses, #H09, etc.)
    const h = (location.hash || '').replace(/^#/, '');
    if (h) {
      if (['overview','concepts','transitions','real_vs_model','hypotheses','literature','feedback'].includes(h)) {
        showTab(h);
      } else if (/^H\d{2}$/.test(h)) {
        showTab('hypotheses');
        setTimeout(() => document.getElementById('card-' + h)?.scrollIntoView({ behavior: 'smooth' }), 80);
      }
    }
  } catch (err) {
    document.getElementById('loadingBanner').innerHTML = `<strong>Could not load dashboard data:</strong> ${esc(err.message)}. Serve via HTTP (e.g. GitHub Pages or <code>python3 -m http.server</code>).`;
  }
}

init();
