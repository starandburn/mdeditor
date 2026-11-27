// 要素の取得
const editor = document.getElementById('editor');
const preview = document.getElementById('preview');
const editorWrapper = document.getElementById('editor-wrapper');
const whitespaceOverlay = document.getElementById('whitespace-overlay');
const showWhitespace = document.getElementById('showWhitespace');
const syncScroll = document.getElementById('syncScroll');
const copyMarkdownBtn = document.getElementById('copyMarkdownBtn');
const clearMarkdownBtn = document.getElementById('clearMarkdownBtn');
const filenameInput = document.getElementById('filename');
const downloadBtn = document.getElementById('downloadBtn');
const loadBtn = document.getElementById('loadBtn');
const editorArea = document.getElementById('editor-area');

// ブラウザー拡大率に応じて、固定UIだけを逆倍率で補正する。
// devicePixelRatioはOS表示倍率も含み得るため、完全な分離はできない。
function updateCompactUiScale() {
    const dpr = Number(window.devicePixelRatio);
    const scale = Number.isFinite(dpr) && dpr > 0 ? 1 / dpr : 1;
    document.documentElement.style.setProperty('--compact-ui-scale', String(scale));
}

function watchCompactUiScale() {
    updateCompactUiScale();
    window.addEventListener('resize', updateCompactUiScale, {passive: true});
    if (window.matchMedia) {
        const query = window.matchMedia('(resolution: 1dppx)');
        const refreshQuery = () => {
            updateCompactUiScale();
            query.addEventListener?.('change', refreshQuery, {once: true});
        };
        query.addEventListener?.('change', refreshQuery, {once: true});
    }
}

watchCompactUiScale();

function containsDroppedFiles(event) {
    return event.dataTransfer && Array.from(event.dataTransfer.types || []).includes('Files');
}

// ページ外へのドロップでブラウザがファイルを開く既定動作を防ぐ。
document.addEventListener('dragover', function(event) {
    if (containsDroppedFiles(event)) event.preventDefault();
});

document.addEventListener('drop', function(event) {
    if (containsDroppedFiles(event)) event.preventDefault();
});

// カスタムレンダラーの作成
const renderer = new marked.Renderer();

// コードブロックのレンダリングをカスタマイズ
renderer.code = function(code, language) {
    // シンタックスハイライトを適用
    const validLanguage = hljs.getLanguage(language) ? language : 'plaintext';
    const highlighted = hljs.highlight(validLanguage, code).value;

    // コードブロックのHTMLを返す
    return `<pre><code class="hljs ${validLanguage}">${highlighted}</code></pre>`;
};

// プレビューの更新
function updatePreview() {
    const rawMarkdown = editor.value;
    updateWhitespaceOverlay();
    const htmlContent = marked(rawMarkdown, {
        renderer: renderer,
        breaks: false, // CommonMark準拠の改行処理
        gfm: true
    });
    preview.innerHTML = htmlContent;

    // MathJaxで数式をレンダリング
    if (window.MathJax && window.MathJax.typesetPromise) {
        MathJax.typesetPromise([preview]).then(() => {
            // 数式のレンダリングが完了した後の処理が必要ならここに記述
        }).catch((err) => console.error('MathJaxレンダリングエラー:', err));
    }
}

const AUTORECOVERY_KEY = 'mdeditor.autorecovery';
const AUTORECOVERY_DELAY = 1000;
const AUTORECOVERY_MAX_AGE = 3 * 60 * 60 * 1000;
let autorecoveryTimer = null;
let urlImportPending = false;

function clearAutorecovery() {
    try {
        localStorage.removeItem(AUTORECOVERY_KEY);
    } catch (error) {
        // localStorageが利用できない環境でも編集は継続する。
    }
}

function saveAutorecovery() {
    if (!editor.value) {
        clearAutorecovery();
        return;
    }

    const draft = {
        markdown: editor.value,
        filename: filenameInput.value,
        savedAt: Date.now()
    };

    try {
        localStorage.setItem(AUTORECOVERY_KEY, JSON.stringify(draft));
    } catch (error) {
        // 保存容量超過やプライベートブラウズ等では何もしない。
    }
}

function cancelAutorecovery() {
    if (autorecoveryTimer === null) return;
    clearTimeout(autorecoveryTimer);
    autorecoveryTimer = null;
}

function scheduleAutorecovery() {
    cancelAutorecovery();

    if (urlImportPending) return;

    if (!editor.value) {
        clearAutorecovery();
        return;
    }

    autorecoveryTimer = setTimeout(function() {
        autorecoveryTimer = null;
        saveAutorecovery();
    }, AUTORECOVERY_DELAY);
}

function readAutorecovery() {
    let rawDraft;

    try {
        rawDraft = localStorage.getItem(AUTORECOVERY_KEY);
    } catch (error) {
        return null;
    }

    if (!rawDraft) return null;

    try {
        const draft = JSON.parse(rawDraft);
        const age = Date.now() - draft.savedAt;
        if (
            !draft ||
            typeof draft.markdown !== 'string' ||
            !draft.markdown ||
            typeof draft.filename !== 'string' ||
            !Number.isFinite(draft.savedAt) ||
            age < 0 ||
            age > AUTORECOVERY_MAX_AGE
        ) {
            clearAutorecovery();
            return null;
        }
        return draft;
    } catch (error) {
        clearAutorecovery();
        return null;
    }
}

function restoreAutorecovery() {
    const draft = readAutorecovery();
    if (!draft) return;

    const message = '前回の編集内容が一時保存されています。復元しますか？\n\n※一時保存は誤操作からの復旧用です。作業の保存にはダウンロードを使用してください。';
    if (!confirm(message)) {
        clearAutorecovery();
        return;
    }

    applyAutorecoveryDraft(draft);
}

function applyAutorecoveryDraft(draft) {
    editor.value = draft.markdown;
    filenameInput.value = draft.filename;
    updatePreview();
}

const URL_IMPORT_MAX_BYTES = 1024 * 1024;

function resolveImportUrl(rawUrl) {
    try {
        const url = new URL(rawUrl, window.location.href);
        if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password) {
            return null;
        }
        return url;
    } catch (error) {
        return null;
    }
}

function isMarkdownImportUrl(url) {
    try {
        return /\.md$/i.test(decodeURIComponent(url.pathname));
    } catch (error) {
        return false;
    }
}

function getImportedFileName(url) {
    const encodedName = url.pathname.split('/').pop();
    if (!encodedName) return 'document';

    try {
        const fileName = decodeURIComponent(encodedName).trim();
        if (!fileName || fileName === '.' || fileName === '..') return 'document';
        return fileName;
    } catch (error) {
        return 'document';
    }
}

async function readImportedText(response) {
    const contentLength = Number(response.headers.get('Content-Length'));
    if (Number.isFinite(contentLength) && contentLength > URL_IMPORT_MAX_BYTES) {
        throw new Error('too-large');
    }

    if (!response.body || !response.body.getReader) {
        const text = await response.text();
        if (new TextEncoder().encode(text).byteLength > URL_IMPORT_MAX_BYTES) {
            throw new Error('too-large');
        }
        return text;
    }

    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    const chunks = [];
    let totalBytes = 0;

    while (true) {
        const result = await reader.read();
        if (result.done) break;

        totalBytes += result.value.byteLength;
        if (totalBytes > URL_IMPORT_MAX_BYTES) {
            await reader.cancel();
            throw new Error('too-large');
        }
        chunks.push(decoder.decode(result.value, {stream: true}));
    }

    chunks.push(decoder.decode());
    return chunks.join('');
}

async function fetchMarkdownFromUrl(url) {
    let response;

    try {
        response = await fetch(url.href, {
            credentials: 'omit',
            redirect: 'follow'
        });
    } catch (error) {
        throw new Error('fetch-failed');
    }

    const finalUrl = resolveImportUrl(response.url);
    if (!finalUrl) throw new Error('invalid-redirect');
    if (!isMarkdownImportUrl(finalUrl)) throw new Error('not-markdown');
    if (!response.ok) throw new Error('http-error');

    return {
        markdown: await readImportedText(response),
        url: finalUrl
    };
}

function resetEditorScroll() {
    editor.scrollTop = 0;
    editor.scrollLeft = 0;
    preview.scrollTop = 0;
    preview.scrollLeft = 0;
    whitespaceOverlay.scrollTop = 0;
    whitespaceOverlay.scrollLeft = 0;
}

function showUrlImportError(error) {
    if (error.message === 'not-markdown') {
        alert('URLから読み込めるファイルは、拡張子が .md のファイルのみです。');
        return;
    }
    if (error.message === 'too-large') {
        alert('教材ファイルが大きすぎます。1 MiB以下のテキストファイルを指定してください。');
        return;
    }
    alert('教材を取得できませんでした。URL、HTTPステータス、CORS設定を確認してください。');
}

async function initializeEditor() {
    editorWrapper.classList.toggle('whitespace-visible', showWhitespace.checked);
    updatePreview();

    const urlParams = new URLSearchParams(window.location.search);
    const hasUrl = urlParams.has('url');
    const rawUrl = urlParams.get('url');
    if (!hasUrl) {
        restoreAutorecovery();
        return;
    }

    urlImportPending = true;
    const importUrl = rawUrl ? resolveImportUrl(rawUrl) : null;
    if (!importUrl) {
        urlImportPending = false;
        alert('教材URLが不正です。HTTP/HTTPSのURLを指定してください。');
        restoreAutorecovery();
        return;
    }
    if (!isMarkdownImportUrl(importUrl)) {
        urlImportPending = false;
        alert('URLから読み込めるファイルは、拡張子が .md のファイルのみです。');
        restoreAutorecovery();
        return;
    }

    try {
        const imported = await fetchMarkdownFromUrl(importUrl);
        const previousDraft = readAutorecovery();

        if (previousDraft) {
            const message = '前回の編集内容が一時保存されています。\n\n新しい教材を読み込むと、前回の一時保存内容は置き換えられます。\n\n新しい教材を読み込みますか？';
            if (!confirm(message)) {
                urlImportPending = false;
                applyAutorecoveryDraft(previousDraft);
                return;
            }
        }

        clearAutorecovery();
        editor.value = imported.markdown;
        filenameInput.value = getImportedFileName(imported.url);
        resetEditorScroll();
        updatePreview();
        resetEditorScroll();
        urlImportPending = false;
        scheduleAutorecovery();
    } catch (error) {
        urlImportPending = false;
        showUrlImportError(error);
        restoreAutorecovery();
    }
}

// エディタの入力イベント
editor.addEventListener('input', updatePreview);
editor.addEventListener('input', scheduleAutorecovery);
filenameInput.addEventListener('input', scheduleAutorecovery);

copyMarkdownBtn.addEventListener('click', async function() {
    if (!editor.value) {
        alert('コピーするMarkdownの内容がありません。');
        return;
    }

    try {
        if (!navigator.clipboard || !navigator.clipboard.writeText) {
            throw new Error('Clipboard API is unavailable');
        }

        await navigator.clipboard.writeText(editor.value);
        const originalLabel = copyMarkdownBtn.textContent;
        copyMarkdownBtn.textContent = 'コピー済み';
        setTimeout(function() {
            copyMarkdownBtn.textContent = originalLabel;
        }, 1500);
    } catch (error) {
        alert('Markdownのコピーに失敗しました。');
    }
});

clearMarkdownBtn.addEventListener('click', function() {
    if (!confirm('Markdownの内容をすべて削除しますか？')) return;

    cancelAutorecovery();
    clearAutorecovery();

    editor.focus();
    editor.setSelectionRange(0, editor.value.length);
    const cleared = document.execCommand('insertText', false, '');

    if (!cleared) {
        editor.value = '';
        editor.dispatchEvent(new Event('input', {bubbles: true}));
    }

    editor.setSelectionRange(0, 0);
    editor.scrollTop = 0;
    editor.scrollLeft = 0;
    preview.scrollTop = 0;
    preview.scrollLeft = 0;
    whitespaceOverlay.scrollTop = 0;
    whitespaceOverlay.scrollLeft = 0;
    clearAutorecovery();
});

// 空白文字可視化の表示を更新（入力値自体は変更しない）
function escapeOverlayText(text) {
    return Array.from(text, function(char) {
        if (char === ' ') return '<span class="whitespace-space"> </span>';
        if (char === '　') return '<span class="whitespace-wide-space">　</span>';
        return char
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;');
    }).join('');
}

function updateWhitespaceOverlay() {
    if (!showWhitespace.checked) return;
    whitespaceOverlay.textContent = '';
    whitespaceOverlay.innerHTML = escapeOverlayText(editor.value);
    syncWhitespaceScroll();
}

showWhitespace.addEventListener('change', function() {
    editorWrapper.classList.toggle('whitespace-visible', showWhitespace.checked);
    updateWhitespaceOverlay();
});

editor.addEventListener('input', updateWhitespaceOverlay);

// Markdown入力欄ではTabを半角スペース4個の入力として扱う
editor.addEventListener('keydown', function(event) {
    if (
        event.key !== 'Tab' ||
        event.isComposing ||
        editorWrapper.classList.contains('ime-composing')
    ) {
        return;
    }

    if (event.shiftKey) {
        event.preventDefault();

        const value = editor.value;
        const selectionStart = editor.selectionStart;
        const selectionEnd = editor.selectionEnd;
        const lineStart = value.lastIndexOf('\n', selectionStart - 1) + 1;
        let spacesToRemove = 0;

        while (
            spacesToRemove < 4 &&
            value.charAt(lineStart + spacesToRemove) === ' '
        ) {
            spacesToRemove++;
        }

        if (spacesToRemove === 0) return;

        const removalEnd = lineStart + spacesToRemove;
        const adjustedStart = Math.max(lineStart, selectionStart - spacesToRemove);
        const adjustedEnd = Math.max(lineStart, selectionEnd - spacesToRemove);

        editor.focus();
        editor.setSelectionRange(lineStart, removalEnd);
        const removed = document.execCommand('insertText', false, '');

        if (!removed) {
            editor.setRangeText('', lineStart, removalEnd, 'end');
            editor.dispatchEvent(new Event('input', {bubbles: true}));
        }

        editor.setSelectionRange(adjustedStart, adjustedEnd);
        return;
    }

    event.preventDefault();
    const start = editor.selectionStart;
    const end = editor.selectionEnd;
    editor.focus();

    // execCommandはtextareaの標準Undo履歴へ登録されるため、まずこちらを試す
    const inserted = document.execCommand('insertText', false, '    ');
    if (!inserted) {
        // 対応しない環境でも入力文字を失わないためのフォールバック。
        // この場合、ブラウザー標準のUndo登録は保証されない。
        editor.setRangeText('    ', start, end, 'end');
        editor.dispatchEvent(new Event('input', {bubbles: true}));
    }
});

function syncWhitespaceScroll() {
    if (!showWhitespace.checked) return;

    whitespaceOverlay.scrollTop = editor.scrollTop;
    whitespaceOverlay.scrollLeft = editor.scrollLeft;
}

let scrollSyncSource = null;

function syncScrollPosition(source, target) {
    if (!syncScroll.checked) return;
    if (scrollSyncSource === source) {
        scrollSyncSource = null;
        return;
    }

    const sourceMax = Math.max(0, source.scrollHeight - source.clientHeight);
    const targetMax = Math.max(0, target.scrollHeight - target.clientHeight);
    const ratio = sourceMax > 0 ? source.scrollTop / sourceMax : 0;
    const targetScrollTop = Math.min(targetMax, Math.max(0, ratio * targetMax));

    if (Math.abs(target.scrollTop - targetScrollTop) < 1) return;

    scrollSyncSource = target;
    target.scrollTop = targetScrollTop;
}

editor.addEventListener('scroll', function() {
    syncWhitespaceScroll();
    syncScrollPosition(editor, preview);
});

preview.addEventListener('scroll', function() {
    syncScrollPosition(preview, editor);
});

syncScroll.addEventListener('change', function() {
    if (syncScroll.checked) syncScrollPosition(editor, preview);
});

editor.addEventListener('compositionstart', function() {
    editorWrapper.classList.add('ime-composing');
});

editor.addEventListener('compositionend', function() {
    editorWrapper.classList.remove('ime-composing');
    updateWhitespaceOverlay();
});

// ページ終了時は保留中の自動保存を同期的に実行する。
window.addEventListener('pagehide', function() {
    cancelAutorecovery();
    if (!urlImportPending) saveAutorecovery();
});

function downloadAsMarkdown(fileName) {
    let mdFileName = fileName;
    if (!/\.md$/i.test(mdFileName)) {
        mdFileName += '.md';
    }
    const text = editor.value;
    const blob = new Blob([text], {type: 'text/markdown;charset=utf-8'});
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = mdFileName;
    a.click();
}

// ダウンロードボタンのイベント（Markdown形式で直接保存）
downloadBtn.addEventListener('click', function() {
    let fileName = filenameInput.value.trim() || 'document';
    fileName = fileName.replace(/[/\\?%*:|"<>]/g, '');
    fileName = fileName.trim() || 'document';
    downloadAsMarkdown(fileName);
});

// Ctrl + S ショートカットキーの設定
document.addEventListener('keydown', function(e) {
    if (e.ctrlKey && e.key === 's') {
        e.preventDefault();
        downloadBtn.click();
    }
});

// ファイルの読み込み機能
function loadMarkdown(event) {
    const fileInput = document.createElement('input');
    fileInput.type = 'file';
    fileInput.accept = '.md, .markdown, .txt';
    fileInput.onchange = function(e) {
        const file = e.target.files[0];
        if (file) {
            filenameInput.value = file.name.replace(/\.[^/.]+$/, "");
            const reader = new FileReader();
            reader.onload = function(e) {
                editor.value = e.target.result;
                updatePreview();
                scheduleAutorecovery();
            };
            reader.readAsText(file);
        }
    };
    fileInput.click();
}

function loadMarkdownFile(file) {
    if (!file) return;

    if (!/\.(md|markdown|txt)$/i.test(file.name)) {
        alert('Markdown またはテキストファイルを選択してください。');
        return;
    }

    filenameInput.value = file.name;

    const reader = new FileReader();
    reader.onload = function(event) {
        editor.value = event.target.result;
        resetEditorScroll();
        updatePreview();
        scheduleAutorecovery();
    };
    reader.readAsText(file);
}

editorArea.addEventListener('dragover', function(event) {
    event.preventDefault();
    editorArea.classList.add('file-dragover');
});

editorArea.addEventListener('dragleave', function(event) {
    if (!editorArea.contains(event.relatedTarget)) {
        editorArea.classList.remove('file-dragover');
    }
});

editorArea.addEventListener('drop', function(event) {
    event.preventDefault();
    editorArea.classList.remove('file-dragover');

    const file = event.dataTransfer.files[0];
    if (!file) return;

    if (editor.value && !confirm('現在入力されている内容を破棄して、ファイルを開きますか？')) {
        return;
    }

    loadMarkdownFile(file);
});

// ファイルを開くボタンのイベント
loadBtn.addEventListener('click', loadMarkdown);

// 初期表示とURL指定教材の読み込み
initializeEditor();
