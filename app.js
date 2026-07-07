const state = {
  data: null,
  view: "browse",
  query: "",
  specialty: "all",
  axis: "all",
  renderMode: "all",
  providers: new Set(),
  compareA: "",
  compareB: "",
  selectedQuestionId: null,
  compact: false,
  answerMode: "all",
};

const providerColors = {
  "chatgpt-curate-mcp-one-by-one": "#6d5bd0",
  "claude-opus-4-8": "#2f5f98",
  "gemini-3.1-pro": "#a55f13",
  "gpt-5.5": "#0f766e",
  openevidence: "#a64059",
};

const choicePoints = {
  strongly_a: [2, 0],
  slightly_a: [1.5, 0.5],
  tie: [1, 1],
  slightly_b: [0.5, 1.5],
  strongly_b: [0, 2],
};

const axisLabels = {
  accuracy: "Accuracy",
  clinical_utility: "Clinical Utility",
  completeness: "Completeness",
  source_quality: "Source Quality",
  verifiability: "Verifiability",
};

const renderLabels = {
  qa_text_only: "Text only",
  qa_text_citations: "Text + citations",
};

const els = {
  status: document.querySelector("#dataset-status"),
  questionCount: document.querySelector("#question-count"),
  answerCount: document.querySelector("#answer-count"),
  ratingCount: document.querySelector("#rating-count"),
  providerCount: document.querySelector("#provider-count"),
  tabs: document.querySelectorAll(".tab"),
  search: document.querySelector("#search-input"),
  specialty: document.querySelector("#specialty-select"),
  axis: document.querySelector("#axis-select"),
  render: document.querySelector("#render-select"),
  providerFilter: document.querySelector("#provider-filter"),
  compareA: document.querySelector("#compare-a"),
  compareB: document.querySelector("#compare-b"),
  reset: document.querySelector("#reset-filters"),
  toggleDensity: document.querySelector("#toggle-density"),
  filteredCount: document.querySelector("#filtered-count"),
  questionList: document.querySelector("#question-list"),
  detail: document.querySelector("#detail-panel"),
  views: document.querySelectorAll(".view"),
  leaderboard: document.querySelector("#leaderboard"),
  leaderboardSubtitle: document.querySelector("#leaderboard-subtitle"),
  pairs: document.querySelector("#pairwise-matrix"),
  pairsSubtitle: document.querySelector("#pairs-subtitle"),
};

init();

async function init() {
  bindEvents();
  try {
    const response = await fetch("./data/real_pocqi.json");
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    state.data = await response.json();
    hydrateControls();
    updateStats();
    render();
  } catch (error) {
    els.status.textContent = "Could not load local JSON";
    els.detail.innerHTML = `<div class="empty-state">Failed to load data: ${escapeHtml(error.message)}</div>`;
  }
}

function bindEvents() {
  els.tabs.forEach((tab) => {
    tab.addEventListener("click", () => {
      state.view = tab.dataset.view;
      render();
    });
  });

  els.search.addEventListener("input", () => {
    state.query = els.search.value.trim().toLowerCase();
    render();
  });

  els.specialty.addEventListener("change", () => {
    state.specialty = els.specialty.value;
    state.selectedQuestionId = null;
    render();
  });

  els.axis.addEventListener("change", () => {
    state.axis = els.axis.value;
    render();
  });

  els.render.addEventListener("change", () => {
    state.renderMode = els.render.value;
    render();
  });

  els.compareA.addEventListener("change", () => {
    state.compareA = els.compareA.value;
    if (state.compareA === state.compareB) state.compareB = nextProvider(state.compareA);
    render();
  });

  els.compareB.addEventListener("change", () => {
    state.compareB = els.compareB.value;
    if (state.compareA === state.compareB) state.compareA = nextProvider(state.compareB);
    render();
  });

  els.reset.addEventListener("click", () => {
    resetFilters();
    render();
  });

  els.toggleDensity.addEventListener("click", () => {
    state.compact = !state.compact;
    els.toggleDensity.textContent = state.compact ? "Roomy" : "Compact";
    renderQuestionList(getFilteredQuestions());
  });

  els.detail.addEventListener("click", async (event) => {
    const copyButton = event.target.closest("[data-copy-provider]");
    if (copyButton) {
      const provider = copyButton.dataset.copyProvider;
      const selected = getSelectedQuestion();
      const answer = selected?.answers.find((item) => item.provider_key === provider);
      if (answer) {
        await navigator.clipboard.writeText(answer.answer_markdown);
        copyButton.textContent = "Copied";
        setTimeout(() => {
          copyButton.textContent = "Copy";
        }, 900);
      }
      return;
    }

    const modeButton = event.target.closest("[data-answer-mode]");
    if (modeButton) {
      state.answerMode = modeButton.dataset.answerMode;
      renderDetail();
    }
  });
}

function hydrateControls() {
  const { metadata } = state.data;
  state.providers = new Set(metadata.providers);
  state.compareA = metadata.providers[0];
  state.compareB = metadata.providers[1] ?? metadata.providers[0];

  fillSelect(els.specialty, [
    ["all", "All specialties"],
    ...metadata.specialties.map((item) => [item, item]),
  ]);
  fillSelect(els.axis, [
    ["all", "All axes"],
    ...metadata.axes.map((item) => [item, axisLabels[item] ?? item]),
  ]);
  fillSelect(els.render, [
    ["all", "All render modes"],
    ...metadata.render_modes.map((item) => [item, renderLabels[item] ?? item]),
  ]);
  fillSelect(
    els.compareA,
    metadata.providers.map((item) => [item, providerLabel(item)]),
  );
  fillSelect(
    els.compareB,
    metadata.providers.map((item) => [item, providerLabel(item)]),
  );
  els.compareA.value = state.compareA;
  els.compareB.value = state.compareB;

  els.providerFilter.innerHTML = metadata.providers
    .map((provider) => {
      const count = metadata.provider_answer_counts?.[provider];
      const countLabel = Number.isFinite(count) ? ` <span class="provider-count">${count} answers</span>` : "";
      return `
        <label class="provider-toggle">
          <input type="checkbox" value="${escapeHtml(provider)}" checked />
          <span class="provider-dot" style="background:${providerColors[provider] ?? "#66706c"}"></span>
          <span class="provider-toggle-text">${escapeHtml(providerLabel(provider))}${countLabel}</span>
        </label>
      `;
    })
    .join("");

  els.providerFilter.querySelectorAll("input").forEach((checkbox) => {
    checkbox.addEventListener("change", () => {
      if (checkbox.checked) state.providers.add(checkbox.value);
      else state.providers.delete(checkbox.value);
      render();
    });
  });
}

function updateStats() {
  const { metadata } = state.data;
  els.status.textContent = metadata.dataset;
  els.questionCount.textContent = formatNumber(metadata.questions);
  els.answerCount.textContent = formatNumber(metadata.answers);
  els.ratingCount.textContent = formatNumber(metadata.ratings);
  els.providerCount.textContent = formatNumber(metadata.providers.length);
}

function render() {
  if (!state.data) return;

  els.tabs.forEach((tab) => tab.classList.toggle("is-active", tab.dataset.view === state.view));
  els.views.forEach((view) => view.classList.toggle("is-active", view.id === `${state.view}-view`));

  const questions = getFilteredQuestions();
  if (!state.selectedQuestionId || !questions.some((q) => q.question_id === state.selectedQuestionId)) {
    state.selectedQuestionId = questions[0]?.question_id ?? null;
  }

  renderQuestionList(questions);
  renderDetail();
  renderLeaderboard(questions);
  renderPairs(questions);
}

function getFilteredQuestions() {
  const selectedProviders = [...state.providers];
  return state.data.questions.filter((question) => {
    if (state.specialty !== "all" && question.specialty !== state.specialty) return false;
    if (!state.query) return true;

    const questionMatch =
      question.question_text.toLowerCase().includes(state.query) ||
      question.specialty.toLowerCase().includes(state.query) ||
      question.question_id.toLowerCase().includes(state.query);
    const answerMatch = question.answers.some((answer) => {
      if (!selectedProviders.includes(answer.provider_key)) return false;
      return (
        answer.provider_key.toLowerCase().includes(state.query) ||
        answer.answer_markdown.toLowerCase().includes(state.query)
      );
    });
    return questionMatch || answerMatch;
  });
}

function renderQuestionList(questions) {
  els.filteredCount.textContent = `${formatNumber(questions.length)} ${questions.length === 1 ? "question" : "questions"}`;
  if (!questions.length) {
    els.questionList.innerHTML = `<div class="empty-state">No matching questions</div>`;
    return;
  }

  els.questionList.innerHTML = questions
    .map((question) => {
      const selected = question.question_id === state.selectedQuestionId ? " is-selected" : "";
      const compact = state.compact ? " compact" : "";
      return `
        <button class="question-row${selected}${compact}" type="button" data-question-id="${escapeHtml(question.question_id)}">
          <span class="question-kicker">
            <span class="pill">${escapeHtml(question.specialty)}</span>
            <span class="pill">${question.answers.length} answers</span>
          </span>
          <span class="question-text">${highlight(escapeHtml(question.question_text))}</span>
          <span class="question-foot">
            <span>${question.rating_count} rating rows</span>
            <span>${escapeHtml(question.question_id.slice(0, 8))}</span>
          </span>
        </button>
      `;
    })
    .join("");

  els.questionList.querySelectorAll("[data-question-id]").forEach((button) => {
    button.addEventListener("click", () => {
      state.selectedQuestionId = button.dataset.questionId;
      renderQuestionList(getFilteredQuestions());
      renderDetail();
    });
  });
}

function renderDetail() {
  const question = getSelectedQuestion();
  if (!question) {
    els.detail.innerHTML = `<div class="empty-state">No question selected</div>`;
    return;
  }

  const visibleAnswers = getVisibleAnswers(question);
  const ratings = getRatingsForQuestions([question]);
  const ratingSummary = summarizeRatingsForQuestion(ratings);
  const compareMode = state.answerMode === "compare";

  els.detail.innerHTML = `
    <div class="detail-scroll">
      <header class="detail-head">
        <div class="detail-meta">
          <span class="pill">${escapeHtml(question.specialty)}</span>
          <span class="pill">${question.answers.length} answers</span>
          <span class="pill">${question.rating_count} rating rows</span>
          <span class="pill">${escapeHtml(question.question_id)}</span>
        </div>
        <h2 class="detail-question">${highlight(escapeHtml(question.question_text))}</h2>
        <div class="answer-toolbar">
          <button type="button" class="${state.answerMode === "all" ? "is-active" : ""}" data-answer-mode="all">All answers</button>
          <button type="button" class="${state.answerMode === "compare" ? "is-active" : ""}" data-answer-mode="compare">Compare selected</button>
        </div>
      </header>

      ${ratingSummary.length ? `<div class="rating-strip">${ratingSummary.map(renderRatingChip).join("")}</div>` : ""}

      <div class="answer-grid ${compareMode ? "compare-mode" : ""}">
        ${visibleAnswers.map(renderAnswerCard).join("") || `<div class="empty-state">No selected provider answers</div>`}
      </div>
    </div>
  `;
}

function getVisibleAnswers(question) {
  if (state.answerMode === "compare") {
    const pair = new Set([state.compareA, state.compareB]);
    return question.answers.filter((answer) => pair.has(answer.provider_key));
  }
  return question.answers.filter((answer) => state.providers.has(answer.provider_key));
}

function renderAnswerCard(answer) {
  const color = providerColors[answer.provider_key] ?? "#66706c";
  return `
    <article class="answer-card">
      <div class="answer-title">
        <span class="provider-dot" style="background:${color}"></span>
        <span class="provider-name">${escapeHtml(providerLabel(answer.provider_key))}</span>
        <button class="copy-button" type="button" data-copy-provider="${escapeHtml(answer.provider_key)}">Copy</button>
      </div>
      <div class="markdown">${renderMarkdown(answer.answer_markdown)}</div>
    </article>
  `;
}

function summarizeRatingsForQuestion(ratings) {
  const filtered = ratings.filter(matchesRatingFilters).filter(matchesProviderFilters);
  const byAxis = new Map();
  filtered.forEach((rating) => {
    if (!byAxis.has(rating.axis)) byAxis.set(rating.axis, { axis: rating.axis, rows: 0, ties: 0 });
    const bucket = byAxis.get(rating.axis);
    bucket.rows += 1;
    if (rating.choice === "tie") bucket.ties += 1;
  });
  return [...byAxis.values()].sort((a, b) => a.axis.localeCompare(b.axis));
}

function renderRatingChip(item) {
  return `
    <div class="rating-chip">
      <strong>${escapeHtml(axisLabels[item.axis] ?? item.axis)}</strong>
      <span>${item.rows} rows, ${item.ties} ties</span>
    </div>
  `;
}

function renderLeaderboard(questions) {
  const ratings = getRatingsForQuestions(questions).filter(matchesRatingFilters).filter(matchesProviderFilters);
  const providers = activeProviders();
  const stats = Object.fromEntries(
    providers.map((provider) => [
      provider,
      { provider, points: 0, possible: 0, rows: 0, strongWins: 0, slightWins: 0 },
    ]),
  );

  ratings.forEach((rating) => {
    const points = choicePoints[rating.choice] ?? [1, 1];
    const a = stats[rating.slot_a_provider];
    const b = stats[rating.slot_b_provider];
    if (!a || !b) return;
    a.points += points[0];
    b.points += points[1];
    a.possible += 2;
    b.possible += 2;
    a.rows += 1;
    b.rows += 1;
    if (rating.choice === "strongly_a") a.strongWins += 1;
    if (rating.choice === "strongly_b") b.strongWins += 1;
    if (rating.choice === "slightly_a") a.slightWins += 1;
    if (rating.choice === "slightly_b") b.slightWins += 1;
  });

  const rows = Object.values(stats)
    .filter((item) => item.rows > 0)
    .map((item) => ({
      ...item,
      share: item.possible ? item.points / item.possible : 0,
    }))
    .sort((a, b) => b.share - a.share || b.rows - a.rows);

  els.leaderboardSubtitle.textContent = subtitleFor(ratings.length);
  if (!ratings.length) {
    els.leaderboard.innerHTML = `<div class="empty-state">No ratings for current filters</div>`;
    return;
  }

  els.leaderboard.innerHTML = rows
    .map((row) => {
      const pct = row.share * 100;
      const color = providerColors[row.provider] ?? "#66706c";
      return `
        <div class="leader-row">
          <strong>${escapeHtml(providerLabel(row.provider))}</strong>
          <div class="bar-track" aria-hidden="true">
            <div class="bar-fill" style="width:${pct.toFixed(1)}%;background:${color}"></div>
          </div>
          <span class="leader-score">${pct.toFixed(1)}%</span>
          <span class="leader-count">${row.rows} rows</span>
        </div>
      `;
    })
    .join("");
}

function renderPairs(questions) {
  const ratings = getRatingsForQuestions(questions).filter(matchesRatingFilters).filter(matchesProviderFilters);
  const ratedProviders = new Set();
  ratings.forEach((rating) => {
    ratedProviders.add(rating.slot_a_provider);
    ratedProviders.add(rating.slot_b_provider);
  });
  const providers = activeProviders().filter((provider) => ratedProviders.has(provider));
  els.pairsSubtitle.textContent = subtitleFor(ratings.length);

  if (providers.length < 2) {
    els.pairs.innerHTML = `<div class="empty-state">Select at least two providers with pairwise ratings</div>`;
    return;
  }

  if (!ratings.length) {
    els.pairs.innerHTML = `<div class="empty-state">No pairwise ratings for current filters</div>`;
    return;
  }

  const pairStats = new Map();
  providers.forEach((rowProvider) => {
    providers.forEach((colProvider) => {
      if (rowProvider !== colProvider) {
        pairStats.set(pairKey(rowProvider, colProvider), { points: 0, possible: 0, rows: 0 });
      }
    });
  });

  ratings.forEach((rating) => {
    const points = choicePoints[rating.choice] ?? [1, 1];
    addPairPoint(pairStats, rating.slot_a_provider, rating.slot_b_provider, points[0]);
    addPairPoint(pairStats, rating.slot_b_provider, rating.slot_a_provider, points[1]);
  });

  const header = [`<div class="matrix-head"></div>`]
    .concat(providers.map((provider) => `<div class="matrix-head">${escapeHtml(providerLabel(provider))}</div>`))
    .join("");

  const rows = providers
    .map((rowProvider) => {
      const cells = providers
        .map((colProvider) => {
          if (rowProvider === colProvider) {
            return `<div class="matrix-cell matrix-na">-</div>`;
          }
          const stat = pairStats.get(pairKey(rowProvider, colProvider));
          const pct = stat.possible ? (stat.points / stat.possible) * 100 : 0;
          const color = providerColors[rowProvider] ?? "#66706c";
          return `
            <div class="matrix-cell">
              <span class="matrix-value" style="color:${color}">${pct.toFixed(0)}%</span>
              <span class="matrix-count">${stat.rows} rows</span>
            </div>
          `;
        })
        .join("");
      return `<div class="matrix-head matrix-row-label">${escapeHtml(providerLabel(rowProvider))}</div>${cells}`;
    })
    .join("");

  els.pairs.innerHTML = `<div class="matrix" style="grid-template-columns:160px repeat(${providers.length}, minmax(130px, 1fr))">${header}${rows}</div>`;
}

function addPairPoint(pairStats, provider, opponent, points) {
  const stat = pairStats.get(pairKey(provider, opponent));
  if (!stat) return;
  stat.points += points;
  stat.possible += 2;
  stat.rows += 1;
}

function getRatingsForQuestions(questions) {
  const ids = new Set(questions.map((question) => question.question_id));
  return state.data.ratings.filter((rating) => ids.has(rating.question_id));
}

function matchesRatingFilters(rating) {
  if (state.axis !== "all" && rating.axis !== state.axis) return false;
  if (state.renderMode !== "all" && rating.render_mode !== state.renderMode) return false;
  return true;
}

function matchesProviderFilters(rating) {
  return state.providers.has(rating.slot_a_provider) && state.providers.has(rating.slot_b_provider);
}

function activeProviders() {
  return state.data.metadata.providers.filter((provider) => state.providers.has(provider));
}

function getSelectedQuestion() {
  return state.data?.questions.find((question) => question.question_id === state.selectedQuestionId);
}

function fillSelect(select, options) {
  select.innerHTML = options
    .map(([value, label]) => `<option value="${escapeHtml(value)}">${escapeHtml(label)}</option>`)
    .join("");
}

function resetFilters() {
  state.query = "";
  state.specialty = "all";
  state.axis = "all";
  state.renderMode = "all";
  state.providers = new Set(state.data.metadata.providers);
  state.answerMode = "all";
  state.selectedQuestionId = null;

  els.search.value = "";
  els.specialty.value = "all";
  els.axis.value = "all";
  els.render.value = "all";
  els.providerFilter.querySelectorAll("input").forEach((input) => {
    input.checked = true;
  });
}

function nextProvider(current) {
  return state.data.metadata.providers.find((provider) => provider !== current) ?? current;
}

function pairKey(a, b) {
  return `${a}__${b}`;
}

function subtitleFor(rows) {
  const bits = [];
  if (state.specialty !== "all") bits.push(state.specialty);
  if (state.axis !== "all") bits.push(axisLabels[state.axis] ?? state.axis);
  if (state.renderMode !== "all") bits.push(renderLabels[state.renderMode] ?? state.renderMode);
  bits.push(`${formatNumber(rows)} rating rows`);
  return bits.join(" · ");
}

function providerLabel(provider) {
  return provider
    .replace("chatgpt-curate-mcp-one-by-one", "ChatGPT + Curate MCP")
    .replace("claude-opus-4-8", "Claude Opus 4.8")
    .replace("gemini-3.1-pro", "Gemini 3.1 Pro")
    .replace("gpt-5.5", "GPT-5.5")
    .replace("openevidence", "OpenEvidence");
}

function renderMarkdown(markdown) {
  const text = String(markdown ?? "").replace(/\r\n/g, "\n");
  const blocks = text.split(/\n{2,}/);
  return blocks
    .map((block) => {
      const trimmed = block.trim();
      if (!trimmed) return "";
      if (trimmed.startsWith("```")) {
        return `<pre><code>${escapeHtml(trimmed.replace(/^```[a-z]*\n?/i, "").replace(/```$/, ""))}</code></pre>`;
      }
      if (/^#{2,4}\s/.test(trimmed)) {
        const level = Math.min(4, Math.max(3, trimmed.match(/^#+/)[0].length));
        return `<h${level}>${formatInline(escapeHtml(trimmed.replace(/^#{2,4}\s/, "")))}</h${level}>`;
      }
      if (/^[-*]\s/m.test(trimmed) && trimmed.split("\n").every((line) => /^[-*]\s/.test(line.trim()))) {
        return `<ul>${trimmed
          .split("\n")
          .map((line) => `<li>${formatInline(escapeHtml(line.trim().replace(/^[-*]\s/, "")))}</li>`)
          .join("")}</ul>`;
      }
      if (/^\d+[.)]\s/m.test(trimmed) && trimmed.split("\n").every((line) => /^\d+[.)]\s/.test(line.trim()))) {
        return `<ol>${trimmed
          .split("\n")
          .map((line) => `<li>${formatInline(escapeHtml(line.trim().replace(/^\d+[.)]\s/, "")))}</li>`)
          .join("")}</ol>`;
      }
      return `<p>${formatInline(escapeHtml(trimmed)).replace(/\n/g, "<br>")}</p>`;
    })
    .join("");
}

function formatInline(value) {
  return value
    .replace(/`([^`]+)`/g, "<code>$1</code>")
    .replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>")
    .replace(/\*([^*]+)\*/g, "<em>$1</em>")
    .replace(
      /\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)/g,
      '<a href="$2" target="_blank" rel="noreferrer">$1</a>',
    );
}

function highlight(value) {
  if (!state.query) return value;
  const escapedQuery = state.query.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return value.replace(new RegExp(`(${escapedQuery})`, "ig"), "<mark>$1</mark>");
}

function escapeHtml(value) {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#039;");
}

function formatNumber(value) {
  return new Intl.NumberFormat("en-US").format(value);
}
