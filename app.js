// AI Redline Demo
// AI の修正提案を Apryse DOCX Editor（WebViewer 12.x）にトラックチェンジとして適用する。

// ライセンスキーは環境変数 VITE_DEMO_KEY（.env）から読み込む
const LICENSE_KEY = import.meta.env.VITE_DEMO_KEY;
// トラックチェンジの変更者名（任意の名前に変更できます）
const AI_AUTHOR = "AI Assistant";

import { SUGGESTIONS } from "./suggestions.js";

// ---------------------------------------------------------------------------
// 状態
// ---------------------------------------------------------------------------
const STATUS = {
  pending: { label: "未適用", cls: "pending" },
  applied: { label: "適用済み（レビュー待ち）", cls: "applied" },
  accepted: { label: "承認済み", cls: "accepted" },
  rejected: { label: "却下済み", cls: "rejected" },
  failed: { label: "適用失敗", cls: "failed" },
  // WebViewer 標準 UI で承認・却下された場合（どちらかは区別できない）
  resolved: { label: "解決済み", cls: "resolved" },
};

const suggestions = SUGGESTIONS.map((s) => ({
  ...s,
  status: "pending",
  changeIds: [],
  message: "",
}));

let instance = null;
let documentViewer = null;
let annotationManager = null;
let doc = null;
let officeEditor = null;
let tcm = null;
let trackedChanges = [];
let busy = false; // 処理中は全ボタンを無効化して二重クリックを防ぐ
let authorChecked = false;

const $ = (sel) => document.querySelector(sel);

// ---------------------------------------------------------------------------
// WebViewer の初期化
// ---------------------------------------------------------------------------
WebViewer(
  {
    path: "lib/webviewer",
    // 未設定またはプレースホルダーのままの場合はキーを渡さない（透かし付きのデモモードで動作する）
    licenseKey:
      !LICENSE_KEY || LICENSE_KEY === "YOUR_LICENSE_KEY" ? undefined : LICENSE_KEY,
    initialDoc: "files/legal-contract.docx",
    initialMode: WebViewer.Modes.DOCX_EDITOR,
    officeEditorOptions: {
      // 読み込み時点から校閲モードで開く（setEditMode() による切り替えはしない）
      initialEditMode: WebViewer.InitialEditModes.REVIEWING,
    },
  },
  document.getElementById("viewer"),
)
  .then((inst) => {
    instance = inst;
    ({ documentViewer, annotationManager } = inst.Core);

    // 変更者名を AI_AUTHOR にする（ドキュメント読み込み前に設定しておく）
    setCurrentUserSafe();

    documentViewer.addEventListener("documentLoaded", onDocumentLoaded);
  })
  .catch((err) => {
    console.error("[AI Redline] WebViewer の初期化に失敗しました", err);
    setViewerStatus(
      "WebViewer の初期化に失敗しました（コンソールを確認してください）",
      true,
    );
    toast("WebViewer の初期化に失敗しました", "error");
  });

function setCurrentUserSafe() {
  try {
    annotationManager.setCurrentUser(AI_AUTHOR);
  } catch (err) {
    console.error("[AI Redline] setCurrentUser に失敗しました", err);
  }
}

async function onDocumentLoaded() {
  try {
    doc = documentViewer.getDocument();
    officeEditor = doc.getOfficeEditor();
    tcm = officeEditor.getTrackedChangeManager();

    // 念のため読み込み後にも再設定（モード切り替えは行わない）
    setCurrentUserSafe();

    doc.addEventListener("trackedChangesUpdated", scheduleSync);

    setViewerStatus("校閲モードで読み込みました");
    await syncTrackedChanges();
    render();
  } catch (err) {
    console.error("[AI Redline] documentLoaded の処理に失敗しました", err);
    setViewerStatus("ドキュメントの初期化に失敗しました", true);
    toast("ドキュメントの初期化に失敗しました", "error");
  }
}

// ---------------------------------------------------------------------------
// 検索ヘルパー
// ---------------------------------------------------------------------------
// 特殊な空白を半角スペースに置き換える（1 文字 → 1 文字なので位置はずれない）
const normalize = (str) =>
  (str || "").replace(/[\u00a0\u2000-\u200b\u3000\t\r\n]/g, " ");
const isWordChar = (ch) => !!ch && /[\p{L}\p{N}_]/u.test(ch);

/**
 * 検索結果のうち、context の中の target の位置にちょうど一致するものだけを返す。
 *
 * 実測では ambientStr は「ヒット位置の前後 10 語程度の窓」で、context が窓の端で切れることがある
 * （例: "transfer all his legal" の "transfer" が窓に入らない）。また Search.Mode の
 * e_case_sensitive / e_whole_word を指定しても "HIS" や "this" がヒットする。
 * そのため ambientStr.includes(context) ではなく、次の条件で絞り込む。
 *
 * 1) resultStr が target と完全一致（大文字小文字を区別）
 * 2) ambientStr の resultStrStart を基準に context を重ね、窓の範囲内にある文字がすべて一致する
 *    （窓の外にはみ出した部分は比較しない）。target の前後のどちらか一方以上で context の文字を
 *    1 文字以上照合できていること
 * 3) target の直前・直後が単語の構成文字でない（単語単位の一致）
 * 4) pageNum + resultStrStart + ambientStr で重複を除去
 */
function matchesContext(r, s) {
  const target = normalize(s.target);
  const context = normalize(s.context);
  const amb = normalize(r.ambientStr);
  const offsetInContext = context.indexOf(target);
  const start = r.resultStrStart;

  if (normalize(r.resultStr) !== target) return false;
  if (offsetInContext < 0 || typeof start !== "number") return false;
  if (amb.slice(start, start + target.length) !== target) return false;
  if (isWordChar(amb[start - 1]) || isWordChar(amb[start + target.length]))
    return false;

  const base = start - offsetInContext; // context の先頭に対応する ambientStr 上の位置
  let compared = 0;
  for (let k = 0; k < context.length; k++) {
    if (k >= offsetInContext && k < offsetInContext + target.length) continue; // target 部分は確認済み
    const ch = amb[base + k];
    if (ch === undefined) continue; // 窓の外
    if (ch !== context[k]) return false;
    compared++;
  }
  return compared > 0 || context === target;
}

function filterHits(results, s) {
  const seen = new Set();
  return results
    .filter((r) => matchesContext(r, s))
    .filter((r) => {
      const key = `${r.pageNum}|${r.resultStrStart}|${r.ambientStr}`;
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });
}

async function findHits(s) {
  const Mode = instance.Core.Search.Mode;
  // 大文字小文字・単語単位の判定は filterHits 側で行う（SDK の Mode 指定は効かないため保険として指定）
  const modes = [
    Mode.e_case_sensitive,
    Mode.e_whole_word,
    Mode.e_ambient_string,
  ];
  const results = await documentViewer.search(s.target, modes).getAll();
  const hits = filterHits(results, s);
  console.info(
    `[AI Redline] search "${s.target}": 検索 ${results.length} 件 → 絞り込み ${hits.length} 件`,
  );
  console.table(
    results.map((r) => ({
      pageNum: r.pageNum,
      resultStr: r.resultStr,
      resultStrStart: r.resultStrStart,
      ambientStr: r.ambientStr,
      matched: hits.includes(r),
    })),
  );
  return hits;
}

// ---------------------------------------------------------------------------
// 適用・承認・却下・移動
// ---------------------------------------------------------------------------
async function applySuggestion(s) {
  if (s.status !== "pending" && s.status !== "failed") return;
  try {
    const hits = await findHits(s);
    if (hits.length !== 1) {
      // 0 件または複数件のときは置換しない
      return setStatus(s, "failed", `一致件数: ${hits.length}`);
    }

    clearSearchHighlight(); // プレビューのハイライトが残らないように消しておく
    const before = new Set((await getTrackedChangesSafe()).map((c) => c.id));
    s.applying = true; // 同期処理で途中状態を誤判定しないようにする
    await documentViewer.replace(hits, s.replacement); // REVIEWING モードなのでトラックチェンジになる
    const after = await getTrackedChangesSafe();
    const added = after.filter((c) => !before.has(c.id));
    s.changeIds = added.map((c) => c.id);
    s.applying = false;

    console.info(
      `[AI Redline] ${s.id}: 置換で作られたトラックチェンジ ${added.length} 件`,
      added.map(describeChange),
    );
    checkAuthor(added);

    if (s.changeIds.length) {
      setStatus(s, "applied", `トラックチェンジ ${s.changeIds.length} 件`);
      await tcm.navigateToTrackedChange(s.changeIds[0]);
    } else {
      setStatus(s, "failed", "トラックチェンジが作成されませんでした");
    }
  } catch (err) {
    s.applying = false;
    console.error(`[AI Redline] ${s.id} の適用に失敗しました`, err);
    setStatus(s, "failed", err && err.message ? err.message : String(err));
  } finally {
    trackedChanges = await getTrackedChangesSafe();
    render();
  }
}

// 承認・却下は必ずこの関数を経由し、カードの状態を「承認済み」「却下済み」にする
// （SDK のイベントでは承認か却下かを区別できないため）
async function resolveSuggestion(s, action) {
  if (s.status !== "applied") return;
  const ids = currentIds(s);
  try {
    s.resolving = true;
    if (ids.length) {
      if (action === "accept") await tcm.acceptTrackedChanges(ids);
      else await tcm.rejectTrackedChanges(ids);
    }
    setStatus(s, action === "accept" ? "accepted" : "rejected");
  } catch (err) {
    console.error(
      `[AI Redline] ${s.id} の${action === "accept" ? "承認" : "却下"}に失敗しました`,
      err,
    );
    toast(
      `${s.id}: ${action === "accept" ? "承認" : "却下"}に失敗しました`,
      "error",
    );
  } finally {
    s.resolving = false;
    trackedChanges = await getTrackedChangesSafe();
    render();
  }
}

async function navigateSuggestion(s) {
  const ids = currentIds(s);
  if (!ids.length)
    return toast("該当するトラックチェンジが見つかりません", "error");
  try {
    await tcm.navigateToTrackedChange(ids[0]);
    await tcm.selectTrackedChange(ids[0]);
  } catch (err) {
    console.error(`[AI Redline] ${s.id} への移動に失敗しました`, err);
    toast("該当箇所への移動に失敗しました", "error");
  }
}

// 適用前のプレビュー: 置換対象を検索結果としてハイライトし、その位置までスクロールする
// （まだトラックチェンジが無いので navigateToTrackedChange は使えない）
async function previewSuggestion(s) {
  try {
    const hits = await findHits(s);
    if (hits.length !== 1) {
      // プレビューでは状態を変えず、通知だけする
      return toast(
        `${s.id}: 該当箇所を特定できません（一致件数: ${hits.length}）`,
        "error",
      );
    }
    // displaySearchResult: 検索結果をハイライトし、ビューの中央に来るようにスクロールする
    // （DOCX Editor では setActiveSearchResult 単体ではスクロールしなかったため、こちらを使う）
    documentViewer.displaySearchResult(hits[0]);
  } catch (err) {
    console.error(`[AI Redline] ${s.id} の該当箇所の表示に失敗しました`, err);
    toast("該当箇所の表示に失敗しました", "error");
  }
}

function clearSearchHighlight() {
  try {
    documentViewer.clearSearchResults();
  } catch (err) {
    console.error("[AI Redline] clearSearchResults に失敗しました", err);
  }
}

// 提案に紐付くトラックチェンジのうち、まだ文書に残っているもの
function currentIds(s) {
  const live = new Set(trackedChanges.map((c) => c.id));
  return s.changeIds.filter((id) => live.has(id));
}

// ---------------------------------------------------------------------------
// 一括操作（直列で実行）
// ---------------------------------------------------------------------------
async function applyAll() {
  for (const s of suggestions) {
    if (s.status === "pending") await applySuggestion(s);
  }
}

async function resolveAll(action) {
  for (const s of suggestions) {
    if (s.status === "applied") await resolveSuggestion(s, action);
  }
}

async function download() {
  try {
    const data = await doc.getFileData({ downloadType: "office" });
    const blob = new Blob([new Uint8Array(data)], {
      type: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "legal-contract-redlined.docx";
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    toast("legal-contract-redlined.docx をダウンロードしました");
  } catch (err) {
    console.error("[AI Redline] ダウンロードに失敗しました", err);
    toast("ダウンロードに失敗しました", "error");
  }
}

// ボタン操作を busy フラグで直列化する
async function runExclusive(fn) {
  if (busy) return;
  busy = true;
  render();
  try {
    await fn();
  } finally {
    busy = false;
    render();
  }
}

// ---------------------------------------------------------------------------
// 表示の同期
// ---------------------------------------------------------------------------
async function getTrackedChangesSafe() {
  if (!tcm) return [];
  try {
    return (await tcm.getTrackedChanges()) || [];
  } catch (err) {
    console.error("[AI Redline] getTrackedChanges に失敗しました", err);
    return [];
  }
}

let syncTimer = null;
function scheduleSync() {
  clearTimeout(syncTimer);
  syncTimer = setTimeout(async () => {
    await syncTrackedChanges();
    render();
  }, 100);
}

// トラックチェンジ一覧を取り直し、WebViewer 標準 UI での承認・却下を検知する
async function syncTrackedChanges() {
  trackedChanges = await getTrackedChangesSafe();
  const live = new Set(trackedChanges.map((c) => c.id));
  for (const s of suggestions) {
    if (s.status !== "applied" || s.applying || s.resolving) continue;
    if (s.changeIds.length && s.changeIds.every((id) => !live.has(id))) {
      setStatus(s, "resolved", "WebViewer の UI で承認または却下されました", {
        silent: true,
      });
    }
  }
}

function setStatus(s, status, message = "", { silent = false } = {}) {
  s.status = status;
  s.message = message;
  if (status === "failed" && !silent)
    toast(
      `${s.id}「${s.title}」: 適用失敗${message ? `（${message}）` : ""}`,
      "error",
    );
  render();
}

function checkAuthor(added) {
  if (authorChecked || !added.length) return;
  authorChecked = true;
  const authors = [...new Set(added.map((c) => c.author))];
  if (authors.every((a) => a === AI_AUTHOR)) {
    console.info(
      `[AI Redline] setCurrentUser('${AI_AUTHOR}') は変更者名に反映されています`,
    );
  } else {
    console.warn(
      `[AI Redline] setCurrentUser('${AI_AUTHOR}') が変更者名に反映されていません。実際の author: ${authors.join(", ")}`,
    );
  }
}

const TYPE_LABEL = ["INSERTED", "DELETED", "FORMATTED"];
function typeLabel(type) {
  const enumObj =
    instance &&
    instance.Core.Document?.OfficeEditor?.TrackedChangeManager
      ?.TrackedChangeType;
  if (enumObj) {
    const name = Object.keys(enumObj).find((k) => enumObj[k] === type);
    if (name) return name;
  }
  return typeof type === "number"
    ? (TYPE_LABEL[type] ?? String(type))
    : String(type);
}

function describeChange(c) {
  return {
    id: c.id,
    type: typeLabel(c.type),
    author: c.author,
    plaintext: c.plaintext ?? c.plainText,
  };
}

// ---------------------------------------------------------------------------
// 描画
// ---------------------------------------------------------------------------
function el(tag, attrs = {}, ...children) {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (k === "class") node.className = v;
    else if (k === "onclick") node.addEventListener("click", v);
    else if (k === "disabled") node.disabled = !!v;
    else node.setAttribute(k, v);
  }
  for (const c of children.flat()) {
    if (c == null || c === false) continue;
    node.append(c instanceof Node ? c : document.createTextNode(String(c)));
  }
  return node;
}

function render() {
  const ready = !!tcm;
  const disabled = !ready || busy;

  $("#btn-apply-all").disabled =
    disabled || !suggestions.some((s) => s.status === "pending");
  $("#btn-accept-all").disabled =
    disabled || !suggestions.some((s) => s.status === "applied");
  $("#btn-reject-all").disabled =
    disabled || !suggestions.some((s) => s.status === "applied");
  $("#btn-download").disabled = disabled;

  const list = $("#suggestion-list");
  list.replaceChildren(
    ...suggestions.map((s) => {
      const st = STATUS[s.status];
      const actions = [];
      if (s.status === "pending" || s.status === "failed") {
        actions.push(
          el(
            "button",
            {
              class: "btn primary",
              disabled,
              onclick: () => runExclusive(() => applySuggestion(s)),
            },
            s.status === "failed" ? "再試行" : "適用する",
          ),
          el(
            "button",
            {
              class: "btn",
              disabled,
              onclick: () => runExclusive(() => previewSuggestion(s)),
            },
            "該当箇所を表示",
          ),
        );
      } else if (s.status === "applied") {
        actions.push(
          el(
            "button",
            {
              class: "btn accept",
              disabled,
              onclick: () => runExclusive(() => resolveSuggestion(s, "accept")),
            },
            "承認",
          ),
          el(
            "button",
            {
              class: "btn reject",
              disabled,
              onclick: () => runExclusive(() => resolveSuggestion(s, "reject")),
            },
            "却下",
          ),
          el(
            "button",
            {
              class: "btn",
              disabled,
              onclick: () => runExclusive(() => navigateSuggestion(s)),
            },
            "該当箇所へ移動",
          ),
        );
      }
      return el(
        "li",
        { class: `card status-${st.cls}` },
        el(
          "div",
          { class: "card-head" },
          el("span", { class: "card-id" }, s.id),
          el("span", { class: "card-title" }, s.title),
          el("span", { class: `badge ${st.cls}` }, st.label),
        ),
        el("p", { class: "reason" }, s.reason),
        el(
          "div",
          { class: "diff" },
          el("del", {}, s.target),
          el("span", { class: "arrow" }, "→"),
          el("ins", {}, s.replacement),
        ),
        s.changeIds.length
          ? el("p", { class: "meta" }, `changeIds: ${s.changeIds.join(", ")}`)
          : null,
        s.message ? el("p", { class: "meta" }, s.message) : null,
        actions.length ? el("div", { class: "card-actions" }, actions) : null,
      );
    }),
  );
}

function setViewerStatus(text, isError = false) {
  const node = $("#viewer-status");
  node.textContent = text;
  node.classList.toggle("error", isError);
}

function toast(message, kind = "info") {
  const node = el("div", { class: `toast ${kind}` }, message);
  $("#toast-container").append(node);
  setTimeout(() => node.classList.add("hide"), 3500);
  setTimeout(() => node.remove(), 4000);
}

// ---------------------------------------------------------------------------
// ツールバー
// ---------------------------------------------------------------------------
$("#btn-apply-all").addEventListener("click", () => runExclusive(applyAll));
$("#btn-accept-all").addEventListener("click", () =>
  runExclusive(() => resolveAll("accept")),
);
$("#btn-reject-all").addEventListener("click", () =>
  runExclusive(() => resolveAll("reject")),
);
$("#btn-download").addEventListener("click", () => runExclusive(download));

render();
