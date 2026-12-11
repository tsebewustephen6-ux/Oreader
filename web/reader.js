"use strict";

const byId = id => document.getElementById(id);
const library = byId("library");
const reader = byId("reader");
const page = byId("page");
const aa = byId("aa");
const dialogs = [...document.querySelectorAll("dialog")];
const collections = readLocal("collections", []);
const librarySort = byId("library-sort");
const collectionFilter = byId("collection-filter");
let selectionMode = false;
const selectedBooks = new Set();
let lastRenderedResults = [];

async function deleteBooks(ids) {
    const idSet = new Set(ids);
    if (!idSet.size) return;
    const db = await database;
    await new Promise((resolve, reject) => {
        const tx = db.transaction("books", "readwrite");
        const store = tx.objectStore("books");
        for (const id of idSet) store.delete(id);
        tx.oncomplete = resolve;
        tx.onerror = () => reject(tx.error);
    });
    for (const collection of collections) {
        collection.books = collection.books.filter(id => !idSet.has(id));
    }
    saveLocal("collections", collections);
    for (const id of idSet) localStorage.removeItem(id);
    if (idSet.has(readLocal("lastBook", null))) localStorage.removeItem("lastBook");
    for (let i = books.length - 1; i >= 0; i--) {
        if (idSet.has(books[i].id)) books.splice(i, 1);
    }
    for (const id of idSet) selectedBooks.delete(id);
    renderLibrary();
}

function confirmAction({ title, message, confirmLabel = "Remove", theme } = {}) {
    return new Promise(resolve => {
        const dialog = byId("confirm-dialog");
        byId("confirm-heading").textContent = title || "Confirm";
        byId("confirm-message").textContent = message || "";
        byId("confirm-ok").textContent = confirmLabel;
        if (theme) dialog.dataset.theme = theme;
        else delete dialog.dataset.theme;
        dialog.returnValue = "";
        dialog.addEventListener("close", () => resolve(dialog.returnValue === "confirm"), { once: true });
        dialog.showModal();
    });
}

function updateBulkActions(collection) {
    const bulkBar = byId("bulk-actions");
    const selectBtn = byId("select-books");
    selectBtn.setAttribute("aria-pressed", String(selectionMode));
    selectBtn.textContent = selectionMode ? "Done" : "Select";
    bulkBar.hidden = !selectionMode;
    if (!selectionMode) return;
    const count = selectedBooks.size;
    byId("selected-count").textContent = `${count} selected`;
    byId("bulk-add-collection").disabled = count === 0;
    const deleteBtn = byId("bulk-delete-books");
    deleteBtn.hidden = Boolean(collection);
    deleteBtn.disabled = count === 0;
    const removeBtn = byId("bulk-remove-collection");
    removeBtn.hidden = !collection;
    removeBtn.disabled = count === 0;
    const allSelected = lastRenderedResults.length > 0 && lastRenderedResults.every(b => selectedBooks.has(b.id));
    byId("select-all-books").textContent = allSelected ? "Clear" : "Select all";
}

function toggleSelectionMode(force) {
    selectionMode = typeof force === "boolean" ? force : !selectionMode;
    if (!selectionMode) selectedBooks.clear();
    renderLibrary();
}

byId("select-books").onclick = () => toggleSelectionMode();
byId("select-all-books").onclick = () => {
    const allSelected = lastRenderedResults.length > 0 && lastRenderedResults.every(b => selectedBooks.has(b.id));
    if (allSelected) selectedBooks.clear();
    else lastRenderedResults.forEach(b => selectedBooks.add(b.id));
    renderLibrary();
};
byId("bulk-add-collection").onclick = () => {
    if (!selectedBooks.size) return;
    openCollections(null, [...selectedBooks]);
};
byId("bulk-remove-collection").onclick = () => {
    const collection = collections.find(item => item.id === collectionFilter.value);
    if (!collection || !selectedBooks.size) return;
    collection.books = collection.books.filter(id => !selectedBooks.has(id));
    saveLocal("collections", collections);
    selectedBooks.clear();
    renderLibrary();
};
byId("bulk-delete-books").onclick = async () => {
    if (!selectedBooks.size) return;
    const count = selectedBooks.size;
    const ok = await confirmAction({
        title: count === 1 ? "Remove book?" : `Remove ${count} books?`,
        message: `This will permanently remove ${count === 1 ? "this book" : `these ${count} books`} from your library and all collections.`,
        confirmLabel: "Remove"
    });
    if (!ok) return;
    deleteBooks([...selectedBooks]);
};
librarySort.value = readLocal("librarySort", "recent");
const defaultAppearance = { size: 21, spacing: "1.57142857", theme: "paper", spread: false };
const appearance = { ...defaultAppearance, ...readLocal("appearance", {}) };
let books = [];
let active;
let selection;
let busy = false;
let resizing;
let statusTimer;

function readLocal(key, fallback) {
    try { return JSON.parse(localStorage.getItem(key)) ?? fallback; }
    catch { return fallback; }
}

function saveLocal(key, value) {
    localStorage.setItem(key, JSON.stringify(value));
}

const database = new Promise((resolve, reject) => {
    const request = indexedDB.open("SteveReader", 1);
    request.onupgradeneeded = () => request.result.createObjectStore("books", { keyPath: "id" });
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
});

async function loadBooks() {
    const db = await database;
    return new Promise((resolve, reject) => {
        const request = db.transaction("books").objectStore("books").getAll();
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error);
    });
}

async function addBook(book) {
    const db = await database;
    return new Promise((resolve, reject) => {
        const transaction = db.transaction("books", "readwrite");
        transaction.objectStore("books").add(book);
        transaction.oncomplete = resolve;
        transaction.onabort = () => reject(transaction.error);
    });
}

function notify(message) {
    clearTimeout(statusTimer);
    byId("status").textContent = message;
    byId("status").hidden = false;
    statusTimer = setTimeout(() => { byId("status").hidden = true; }, 3500);
}

function element(tag, text, className) {
    const node = document.createElement(tag);
    node.textContent = text;
    if (className) node.className = className;
    return node;
}

function makeCover(book) {
    const cover = element("span", "", "cover");
    cover.setAttribute("aria-hidden", "true");
    const fallback = element("span", book.title, "cover-fallback");
    cover.append(fallback);
    if (book.cover) {
        const image = document.createElement("img");
        const url = URL.createObjectURL(book.cover);
        image.alt = "";
        image.onload = () => {
            fallback.remove();
            URL.revokeObjectURL(url);
        };
        image.onerror = () => {
            image.remove();
            URL.revokeObjectURL(url);
        };
        image.hidden = true;
        image.addEventListener("load", () => { image.hidden = false; });
        image.src = url;
        cover.append(image);
    }
    return cover;
}

function renderLibrary() {
    const resume = byId("resume");
    const last = books.find(book => book.id === readLocal("lastBook", "")) ?? books[0];
    resume.replaceChildren();
    resume.hidden = !last;
    if (last) {
        const progress = readLocal(last.id, {});
        const meta = document.createElement("div");
        const button = element("button", "Continue reading", "primary");
        button.onclick = () => openBook(last);
        const detail = [progress.chapter || last.author, progress.percent == null ? "" : `${progress.percent}%`]
            .filter(Boolean).join(" · ");
        meta.append(element("h3", last.title), element("p", detail || "Ready to read"), button);
        resume.append(makeCover(last), meta);
    }

    const query = byId("search").value.trim().toLowerCase();
    const filter = collectionFilter.value;
    collectionFilter.replaceChildren(new Option("All books", ""), ...collections.map(collection =>
        new Option(collection.name, collection.id)));
    collectionFilter.value = filter;
    const collection = collections.find(item => item.id === filter);
    byId("delete-collection").hidden = !collection;
    const readTimes = new Map(books.map(book => [book.id, readLocal(book.id, {}).openedAt ?? 0]));
    const byTitle = (a, b) => a.title.localeCompare(b.title);
    const sorters = {
        recent: (a, b) => {
            if (a.id === b.id) return 0;
            if (a.id === last?.id) return -1;
            if (b.id === last?.id) return 1;
            return readTimes.get(b.id) - readTimes.get(a.id);
        },
        added: (a, b) => (b.addedAt ?? 0) - (a.addedAt ?? 0),
        author: (a, b) => a.author.localeCompare(b.author),
        title: byTitle
    };
    const results = books.filter(book =>
        (!collection || collection.books.includes(book.id)) &&
        `${book.title} ${book.author}`.toLowerCase().includes(query))
        .sort((a, b) => (sorters[librarySort.value] ?? byTitle)(a, b) || byTitle(a, b));
    lastRenderedResults = results;
    updateBulkActions(collection);
    byId("empty").textContent = collection && !collection.books.length ? "This collection is empty." :
        books.length ? "No matching books." :
        "Your library is empty. Import an EPUB to start reading.";
    byId("empty").hidden = results.length > 0;
    byId("shelf").replaceChildren(...results.map(book => {
        const tile = element("button", "", "shelf-book");
        if (selectionMode && selectedBooks.has(book.id)) tile.classList.add("selected");
        tile.append(makeCover(book), element("span", book.title, "book-name"));
        if (book.author) tile.append(element("span", book.author, "author"));
        tile.onclick = () => {
            if (selectionMode) {
                if (selectedBooks.has(book.id)) selectedBooks.delete(book.id);
                else selectedBooks.add(book.id);
                renderLibrary();
            } else {
                openBook(book);
            }
        };
        const wrapper = document.createElement("article");
        if (selectionMode && selectedBooks.has(book.id)) wrapper.classList.add("selected");
        const actions = element("div", "", "card-actions");
        const organize = element("button", "Collections", "book-collections");
        organize.setAttribute("aria-label", `Collections for ${book.title}`);
        organize.onclick = () => openCollections(book);
        const remove = element("button", collection ? "Remove from collection" : "Remove", collection ? "book-remove-col" : "book-remove danger");
        remove.setAttribute("aria-label", collection ? `Remove ${book.title} from ${collection.name}` : `Remove ${book.title}`);
        remove.onclick = async () => {
            if (collection) {
                collection.books = collection.books.filter(id => id !== book.id);
                saveLocal("collections", collections);
                renderLibrary();
            } else {
                const ok = await confirmAction({
                    title: "Remove book?",
                    message: `Remove “${book.title}” from your library and all collections?`,
                    confirmLabel: "Remove"
                });
                if (ok) deleteBooks([book.id]);
            }
        };
        actions.append(organize, remove);
        wrapper.append(tile, actions);
        return wrapper;
    }));
}

function requireEpub(book, data) {
    // Open explicitly so a malformed archive rejects through the same promise.
    return book.open(data, "binary").then(() => book.ready);
}

async function copyEpub(file) {
    const book = ePub();
    try {
        const data = await file.arrayBuffer();
        const hash = await crypto.subtle.digest("SHA-256", data);
        const id = Array.from(new Uint8Array(hash), byte => byte.toString(16).padStart(2, "0")).join("");
        if (books.some(book => book.id === id)) {
            const activeCol = collections.find(c => c.id === collectionFilter.value);
            if (activeCol && !activeCol.books.includes(id)) {
                activeCol.books.push(id);
                saveLocal("collections", collections);
            }
            return "duplicate";
        }
        await requireEpub(book, data);
        if (!book.spine.length) throw new Error("Empty spine");
        const { title, creator } = book.packaging.metadata;
        const cover = book.cover ? await book.archive.getBlob(book.cover).catch(() => null) : null;
        const item = { id, title: title?.trim() || file.name.replace(/\.epub$/i, ""),
            author: creator?.trim() || "", cover, data, addedAt: Date.now() };
        await addBook(item);
        books.unshift(item);
        const activeCol = collections.find(c => c.id === collectionFilter.value);
        if (activeCol && !activeCol.books.includes(id)) {
            activeCol.books.push(id);
            saveLocal("collections", collections);
        }
        if (!readLocal("lastBook", "") && books.length === 1) saveLocal("lastBook", id);
        return "copied";
    } finally {
        book.destroy();
    }
}

async function importFiles(files) {
    busy = true;
    byId("import").disabled = true;
    let copied = 0;
    let duplicate = 0;
    let failed = 0;
    try {
        for (const [index, file] of files.entries()) {
            if (files.length > 1) notify(`Importing EPUB ${index + 1} of ${files.length}…`);
            try {
                if (await copyEpub(file) === "copied") copied++;
                else duplicate++;
            } catch (error) {
                console.error(error);
                failed++;
            }
        }
        renderLibrary();
        const summary = [`${copied} imported`, duplicate ? `${duplicate} already in library` : "",
            failed ? `${failed} couldn’t be imported` : ""].filter(Boolean).join(" · ");
        notify(files.length ? summary : "No EPUBs found in this folder.");
    } finally {
        busy = false;
        byId("import").disabled = false;
    }
}

window.readerFolderCancelled = () => {
    busy = false;
    byId("import").disabled = false;
};
window.readerFolderResult = async files => {
    if (!files) {
        window.readerFolderCancelled();
        notify("Couldn’t open the selected folder.");
        return;
    }
    try {
        await importFiles(files.map(({ name, url }) => ({
            name,
            async arrayBuffer() {
                const response = await fetch(url, { cache: "no-store" });
                if (!response.ok) throw Error("EPUB file unavailable");
                return response.arrayBuffer();
            }
        })));
    } finally {
        window.SteveAndroid?.finishFolder();
    }
};

function flatToc(items, depth = 0) {
    return items.flatMap(item => [
        { label: item.label.trim(), href: item.href, depth },
        ...flatToc(item.subitems ?? [], depth + 1)
    ]);
}

function updateChrome(state) {
    byId("chapter-title").textContent = state.progress.chapter || state.item.title;
    byId("progress").textContent = state.progress.percent == null ? "" : `${state.progress.percent}%`;
    const bookmarked = Boolean(state.progress.bookmark && state.progress.bookmark === state.progress.cfi);
    byId("bookmark").textContent = bookmarked ? "★" : "☆";
    byId("bookmark").setAttribute("aria-pressed", String(bookmarked));
}

function onRelocate(state, location) {
    if (!location.start?.cfi || active !== state) return;
    const start = location.start;
    const section = state.book.spine.get(start.index);
    const chapter = state.toc.find(item => state.book.spine.get(item.href.split("#")[0]) === section);
    const { page, total } = start.displayed ?? {};
    const fraction = total > 1 ? (page - 1) / total : 0;
    const estimated = (start.index + fraction) / Math.max(1, state.book.spine.length);
    // During reflow the new page can begin before the saved passage.
    // Only navigation adopts the new page's start as the reading anchor.
    if (!state.preserveAnchor || !state.progress.cfi) state.progress.cfi = start.cfi;
    state.progress.chapter = chapter?.label || "";
    state.progress.percent = location.atEnd ? 100 : Math.min(99, Math.floor(estimated * 100));
    byId("previous").disabled = location.atStart;
    byId("next").disabled = location.atEnd;
    saveLocal(state.item.id, state.progress);
    updateChrome(state);
}

const fontRules = [false, true].map(italic => {
    const file = italic ? "italic" : "normal";
    return `@font-face { font-family: SteveSerif; src: url("${location.origin}/source-serif-4-latin-wght-${file}.woff2") format("woff2"); font-style: ${file}; font-weight: 200 900; }`;
}).join("\n");

function styleChapter(doc) {
    const head = doc.querySelector("head");
    if (!head) return;
    const style = doc.createElementNS(head.namespaceURI, "style");
    const colors = getComputedStyle(reader);
    const ink = colors.getPropertyValue("--ink").trim();
    const paper = colors.getPropertyValue("--paper").trim();
    style.textContent = fontRules + `
            html, body { background: ${paper} !important; color: ${ink} !important; }
            body { font: ${appearance.size}px/${appearance.spacing} SteveSerif, Georgia, serif !important;
                text-align: start; touch-action: pan-y; }
            p, li, blockquote, div, span { font-family: inherit !important; font-size: inherit !important;
                line-height: inherit !important; color: inherit !important; }
            p, li, blockquote { text-align: start !important; }
            h1, h2, h3, h4 { color: inherit !important; line-height: 1.2; font-family: SteveSerif, Georgia, serif !important; }
            a { color: ${colors.getPropertyValue("--green")} !important; }
            img { max-width: 100%; object-fit: contain; }
        `;
    head.appendChild(style);
}

function setupContent(state, contents) {
    const doc = contents.document;
    let start;
    doc.addEventListener("touchstart", event => {
        const point = event.touches[0];
        start = event.touches.length === 1 ? { x: point.clientX, y: point.clientY, at: performance.now() } : null;
    }, { passive: true });
    doc.addEventListener("touchcancel", () => { start = null; });
    doc.addEventListener("touchend", event => {
        if (!start || event.touches.length || !doc.getSelection()?.isCollapsed) return;
        const point = event.changedTouches[0];
        const dx = point.clientX - start.x;
        const dy = point.clientY - start.y;
        if (Math.abs(dx) >= 36 && Math.abs(dx) > Math.abs(dy) * 1.4 && performance.now() - start.at < 900) {
            event.preventDefault();
            const rtl = state.book.packaging.metadata.direction === "rtl";
            turn((dx < 0) !== rtl ? "next" : "prev");
        }
        start = null;
    }, { passive: false });
    doc.addEventListener("click", event => {
        if (event.target.closest("a") || !doc.getSelection()?.isCollapsed) return;
        const frame = doc.defaultView.frameElement.getBoundingClientRect();
        const screenX = event.clientX + frame.left;
        const screenY = event.clientY + frame.top;
        if (screenX > reader.clientWidth * .25 && screenX < reader.clientWidth * .75 &&
            screenY > reader.clientHeight * .2 && screenY < reader.clientHeight * .8) toggleChrome();
    });
    doc.addEventListener("click", event => {
        const href = event.target.closest("a[href]")?.getAttribute("href");
        if (href && !/^[a-z][a-z0-9+.-]*:/i.test(href)) state.preserveAnchor = false;
    }, { capture: true });
    doc.addEventListener("selectionchange", () => {
        if (selection?.doc === doc && doc.getSelection()?.isCollapsed && !byId("note-dialog").open) {
            clearSelection();
        }
    });
    return state.book.packaging.metadata.layout !== "pre-paginated" ?
        Promise.allSettled([doc.fonts.load("21px SteveSerif"), doc.fonts.load("italic 21px SteveSerif")]) : undefined;
}

function sizePage() {
    const landscape = reader.clientWidth > reader.clientHeight;
    const spread = appearance.spread && landscape && reader.clientWidth >= 720;
    page.style.setProperty("--reading-width", spread ? "1296px" : "640px");
    return { width: page.clientWidth, height: page.clientHeight, spread: spread ? "auto" : "none" };
}

function releaseRendition(state) {
    if (state.book) state.book.destroy();
    state.book = null;
    state.rendition = null;
    page.replaceChildren();
}

async function renderPassage(state) {
    clearSelection();
    releaseRendition(state);
    const { width, height, spread } = sizePage();
    const book = state.book = ePub();
    await requireEpub(book, state.item.data);
    state.toc = flatToc(book.navigation.toc);
    if (state.toc.length <= 1 && book.spine.spineItems.length > 1) {
        state.toc = book.spine.spineItems.map((section, idx) => ({
            label: section.idref && !/^(item|html|section|pgepubid)\d*$/i.test(section.idref)
                ? section.idref.replace(/[-_]+/g, " ")
                : `Chapter ${idx + 1}`,
            href: section.href,
            depth: 0
        }));
    }
    const reflowable = book.packaging.metadata.layout !== "pre-paginated";
    if (reflowable) book.spine.hooks.content.register(styleChapter);
    const rendition = state.rendition = book.renderTo(page, {
        width, height, spread, gap: spread === "auto" ? 32 : 0, minSpreadWidth: 688,
        flow: "paginated", allowScriptedContent: false, allowPopups: false
    });
    const anchor = state.progress.cfi;
    state.preserveAnchor = Boolean(anchor);
    rendition.hooks.content.register(contents => setupContent(state, contents));
    rendition.on("relocated", location => {
        if (state.rendition === rendition) onRelocate(state, location);
    });
    rendition.on("selected", (cfi, contents) => {
        const text = contents.document.getSelection()?.toString();
        if (!text?.trim()) return;
        selection = { cfi, text, doc: contents.document };
        byId("selection").hidden = false;
    });
    rendition.on("markClicked", cfi => {
        const mark = state.progress.marks?.[cfi];
        if (mark?.note) showNote({ cfi, text: mark.text });
    });
    for (const [cfi, mark] of Object.entries(state.progress.marks ?? {})) drawHighlight(cfi, mark);
    const firstRender = new Promise((resolve, reject) => {
        rendition.once("rendered", resolve);
        rendition.once("displayError", reject);
    });
    page.style.visibility = "hidden";
    try {
        await Promise.all([rendition.display(anchor || undefined), firstRender]);
        if (anchor && reflowable) {
            // The first display can measure a page before the book fonts load.
            // Allow the iframe to resize, then resolve the saved CFI in that final layout.
            await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
            await rendition.display(anchor);
        }
    } finally {
        page.style.visibility = "";
    }
}

async function openBook(item) {
    if (busy) return;
    busy = true;
    const state = { item, progress: readLocal(item.id, {}), toc: [] };
    active = state;
    library.hidden = true;
    reader.hidden = false;
    reader.classList.remove("chrome-off");
    applyAppearance();
    updateChrome(state);
    try {
        await renderPassage(state);
        state.progress.openedAt = Date.now();
        saveLocal(item.id, state.progress);
        saveLocal("lastBook", item.id);
    } catch (error) {
        console.error(error);
        closeBook();
        notify("Couldn’t open this EPUB.");
    } finally {
        busy = false;
    }
}

function closeBook() {
    stopSpeech();
    if (active) releaseRendition(active);
    active = null;
    reader.hidden = true;
    showAppearance(false);
    library.hidden = false;
    renderLibrary();
    (byId("resume").querySelector("button") ?? byId("import")).focus();
}

async function repaginate() {
    if (!active) return;
    if (busy) {
        scheduleResize();
        return;
    }
    const state = active;
    busy = true;
    try { await renderPassage(state); }
    catch (error) {
        console.error(error);
        closeBook();
        notify("Couldn’t restore this passage.");
    } finally { busy = false; }
}

function scheduleResize() {
    clearTimeout(resizing);
    resizing = setTimeout(repaginate, 180);
}

async function navigate(action) {
    if (!active?.rendition || busy) return;
    busy = true;
    const state = active;
    stopSpeech();
    clearSelection();
    state.preserveAnchor = false;
    try { await action(state.rendition); }
    catch (error) {
        console.error(error);
        notify("This page couldn’t be loaded.");
    } finally { busy = false; }
}

function turn(direction) {
    return navigate(rendition => rendition[direction]());
}

let playback;
let speechSequence = 0;
const speechRate = byId("speech-rate");
speechRate.value = readLocal("speechRate", "1");

function showSpeechState() {
    byId("speech-controls").hidden = !playback;
    byId("read-aloud").setAttribute("aria-pressed", String(Boolean(playback)));
    byId("speech-toggle").textContent = playback?.paused ? "Resume" : "Pause";
}

function stopSpeech() {
    if (!playback) return;
    playback = null;
    window.SteveAndroid?.stopSpeaking();
    showSpeechState();
}

function speakChunk() {
    playback.id = String(++speechSequence);
    window.SteveAndroid.speak(playback.chunks[playback.index], playback.id,
        playback.language, Number(speechRate.value));
}

window.readerSpeechResult = (id, success) => {
    if (!playback || playback.paused || playback.id !== id) return;
    if (!success) {
        stopSpeech();
        notify("This voice isn’t available. Check Text-to-speech in Android settings.");
    } else if (++playback.index < playback.chunks.length) {
        speakChunk();
    } else {
        stopSpeech();
        notify("End of chapter.");
    }
};

byId("read-aloud").onclick = () => {
    if (!active || busy) return;
    if (playback) {
        stopSpeech();
        return;
    }
    if (!window.SteveAndroid) {
        notify("Read aloud is available in the Android app.");
        return;
    }
    const cfi = active.progress.cfi;
    const start = cfi && active.rendition.getRange(cfi);
    if (!start?.startContainer) {
        notify("There’s no readable text on this page.");
        return;
    }
    const doc = start.startContainer.ownerDocument;
    const range = doc.createRange();
    range.selectNodeContents(doc.body);
    range.setStart(start.startContainer, start.startOffset);
    const chapter = range.cloneContents();
    for (const block of chapter.querySelectorAll("p,div,li,br,h1,h2,h3,h4,h5,h6")) block.append(" ");
    const text = chapter.textContent.replace(/\s+/g, " ").trim();
    const sentences = text.match(/[^.!?]+(?:[.!?]+|$)/gu) ?? [];
    const chunks = sentences.flatMap(sentence => sentence.trim().match(/.{1,240}(?:\s|$)|.{1,240}/gu) ?? []);
    if (!chunks.length) {
        notify("There’s no readable text on this page.");
        return;
    }
    playback = { chunks, index: 0, paused: false,
        language: doc.documentElement.lang || active.book.packaging.metadata.language || "" };
    showSpeechState();
    speakChunk();
};

byId("speech-toggle").onclick = () => {
    if (!playback) return;
    playback.paused = !playback.paused;
    if (playback.paused) window.SteveAndroid.stopSpeaking();
    else speakChunk();
    showSpeechState();
};
byId("speech-stop").onclick = stopSpeech;
speechRate.onchange = () => saveLocal("speechRate", speechRate.value);

function toggleChrome() {
    const hiding = reader.classList.toggle("chrome-off");
    if (hiding) showAppearance(false);
}

function showAppearance(show) {
    aa.hidden = !show;
    byId("appearance").setAttribute("aria-expanded", String(show));
}

function applyAppearance() {
    reader.dataset.theme = appearance.theme;
    for (const name of ["size", "spacing", "theme", "spread"]) byId(name).value = appearance[name];
    byId("smaller").disabled = appearance.size <= 15;
    byId("larger").disabled = appearance.size >= 39;
}

function changeAppearance(values) {
    Object.assign(appearance, values);
    saveLocal("appearance", appearance);
    applyAppearance();
    scheduleResize();
}

function clearSelection() {
    const previous = selection;
    selection = null;
    byId("selection").hidden = true;
    previous?.doc?.getSelection()?.removeAllRanges();
}

const highlightColors = {
    gold: { label: "Gold", fill: "#e9b74e" },
    green: { label: "Green", fill: "#74b897" },
    blue: { label: "Blue", fill: "#73a9e0" },
    pink: { label: "Pink", fill: "#dd85ad" },
    purple: { label: "Purple", fill: "#a28ad7" }
};

function drawHighlight(cfi, mark) {
    const color = highlightColors[mark.color] ?? highlightColors.gold;
    active.rendition.annotations.highlight(cfi, {}, undefined, "reader-highlight", {
        fill: color.fill, "fill-opacity": mark.note ? ".5" : ".38",
        "mix-blend-mode": appearance.theme === "night" ? "screen" : "multiply"
    });
}

function saveMark(passage, note, color) {
    const marks = active.progress.marks ??= {};
    if (marks[passage.cfi]) active.rendition.annotations.remove(passage.cfi, "highlight");
    const mark = marks[passage.cfi] = { text: passage.text, note, color: color ?? marks[passage.cfi]?.color ?? "gold" };
    saveLocal(active.item.id, active.progress);
    drawHighlight(passage.cfi, mark);
    clearSelection();
    notify(note ? "Note saved." : "Passage highlighted.");
}

function chooseHighlight(passage, fromAnnotations = false) {
    const dialog = byId("highlight-dialog");
    dialog.dataset.theme = appearance.theme;
    const current = active.progress.marks?.[passage.cfi];
    byId("highlight-colors").replaceChildren(...Object.entries(highlightColors).map(([id, color]) => {
        const button = element("button", color.label, "highlight-choice");
        const dot = element("span", "", "highlight-dot");
        dot.style.background = color.fill;
        button.prepend(dot);
        button.setAttribute("aria-pressed", String(current?.color === id));
        button.onclick = () => {
            saveMark(passage, current?.note, id);
            dialog.close();
            if (fromAnnotations) openAnnotations();
        };
        return button;
    }));
    dialog.showModal();
    clearSelection();
}

let notePassage;
let noteFromAnnotations = false;
function showNote(passage, fromAnnotations = false) {
    notePassage = passage;
    noteFromAnnotations = fromAnnotations;
    byId("note-text").value = active.progress.marks?.[passage.cfi]?.note || "";
    byId("note-dialog").dataset.theme = appearance.theme;
    byId("note-dialog").showModal();
}

let collectionBook;
let bulkBookIds = [];
function renderCollectionMembers() {
    const members = byId("collection-members");
    const targetIds = collectionBook ? [collectionBook.id] : bulkBookIds;
    if (!targetIds.length) {
        members.replaceChildren();
        return;
    }
    members.replaceChildren(...collections.map(collection => {
        const label = document.createElement("label");
        const input = document.createElement("input");
        input.type = "checkbox";
        const allIn = targetIds.every(id => collection.books.includes(id));
        const someIn = targetIds.some(id => collection.books.includes(id));
        input.checked = allIn;
        input.indeterminate = !allIn && someIn;
        input.onchange = () => {
            if (input.checked) {
                const merged = new Set([...collection.books, ...targetIds]);
                collection.books = [...merged];
            } else {
                collection.books = collection.books.filter(id => !targetIds.includes(id));
            }
            saveLocal("collections", collections);
            renderLibrary();
        };
        label.append(input, document.createTextNode(collection.name));
        return label;
    }));
}

function openCollections(book, bulkIds = []) {
    collectionBook = book;
    bulkBookIds = bulkIds;
    byId("collection-heading").textContent = book ? `Collections for ${book.title}` :
        bulkIds.length ? `Collections for ${bulkIds.length} books` : "New collection";
    byId("create-collection").reset();
    byId("collection-name").setCustomValidity("");
    renderCollectionMembers();
    byId("collection-dialog").showModal();
}

byId("new-collection").onclick = () => openCollections();
byId("collection-name").oninput = event => event.target.setCustomValidity("");
byId("create-collection").onsubmit = event => {
    event.preventDefault();
    const input = byId("collection-name");
    const name = input.value.trim();
    if (!name || collections.some(collection => collection.name.toLowerCase() === name.toLowerCase())) {
        input.setCustomValidity(name ? "A collection already has that name." : "Enter a collection name.");
        input.reportValidity();
        return;
    }
    const collection = { id: crypto.randomUUID(), name, books: collectionBook ? [collectionBook.id] : [] };
    collections.push(collection);
    saveLocal("collections", collections);
    renderLibrary();
    if (!collectionBook) {
        collectionFilter.value = collection.id;
        renderLibrary();
    }
    byId("collection-dialog").close();
};
collectionFilter.onchange = renderLibrary;
let collectionToDelete;
byId("delete-collection").onclick = () => {
    collectionToDelete = collections.find(collection => collection.id === collectionFilter.value);
    if (!collectionToDelete) return;
    byId("delete-collection-description").textContent =
        `Delete “${collectionToDelete.name}”? Its books and annotations stay in your library.`;
    const dialog = byId("delete-collection-dialog");
    dialog.returnValue = "";
    dialog.showModal();
};
byId("delete-collection-dialog").onclose = event => {
    if (event.target.returnValue === "delete" && collectionToDelete) {
        collections.splice(collections.indexOf(collectionToDelete), 1);
        saveLocal("collections", collections);
        collectionFilter.value = "";
        renderLibrary();
        collectionFilter.focus();
    }
    collectionToDelete = null;
};
librarySort.onchange = () => {
    saveLocal("librarySort", librarySort.value);
    renderLibrary();
};

const definitionDialog = byId("definition-dialog");
const definitionBody = byId("definition-body");
let definitionRequest = 0;
byId("define").onclick = async () => {
    if (!selection || busy) return;
    const word = selection.text.trim();
    const request = ++definitionRequest;
    byId("definition-heading").textContent = word.slice(0, 120);
    definitionBody.textContent = "Looking up the selection…";
    definitionDialog.dataset.theme = appearance.theme;
    definitionDialog.showModal();
    clearSelection();
    try {
        const groups = await lookupWord(word);
        if (request !== definitionRequest || !definitionDialog.open) return;
        if (!groups.length) {
            definitionBody.textContent = "No English entry found. Try selecting a single word or a shorter phrase.";
            return;
        }
        definitionBody.replaceChildren(...groups.map(({ part, lemma, senses }) => {
            const group = element("section", "", "definition-group");
            const normalized = dictionaryKey(word);
            const label = dictionaryParts[part] + (normalized === lemma ? "" : ` · ${lemma.replaceAll("_", " ")}`);
            const list = document.createElement("ol");
            for (const [gloss, synonyms] of senses) {
                const item = element("li", gloss);
                const related = synonyms.filter(term => term.toLowerCase() !== lemma).map(term => term.replaceAll("_", " "));
                if (related.length) item.append(element("span", related.join(" · "), "definition-synonyms"));
                list.append(item);
            }
            group.append(element("h3", label), list);
            return group;
        }));
        definitionDialog.scrollTop = 0;
    } catch (error) {
        console.error(error);
        if (request === definitionRequest && definitionDialog.open) {
            definitionBody.textContent = "The offline dictionary couldn’t be opened.";
        }
    }
};
byId("dictionary-license").onclick = async () => {
    const request = ++definitionRequest;
    try {
        const response = await fetch("wordnet-license.txt");
        if (!response.ok) throw Error("License unavailable");
        const license = await response.text();
        if (request !== definitionRequest || !definitionDialog.open) return;
        byId("definition-heading").textContent = "WordNet license";
        const pre = element("pre", license);
        pre.id = "definition-license-text";
        definitionBody.replaceChildren(pre);
    } catch { notify("Couldn’t open the WordNet license."); }
};

function annotationRows() {
    return Object.entries(active.progress.marks ?? {}).reverse();
}

function annotationChapter(cfi) {
    const section = active.book.spine.get(cfi);
    return active.toc.find(item => active.book.spine.get(item.href) === section)?.label ?? "Book";
}

const annotationDialog = byId("annotation-dialog");
function renderAnnotations() {
    const rows = annotationRows();
    byId("export-annotations").disabled = !rows.length;
    byId("annotation-list").replaceChildren(...(rows.length ? rows.map(([cfi, mark]) => {
        const article = element("article", "", "annotation-item");
        const jump = element("button", "", "annotation-jump");
        const color = highlightColors[mark.color] ?? highlightColors.gold;
        const meta = element("span", `${annotationChapter(cfi)} · ${color.label}`, "annotation-meta");
        const dot = element("i", "", "highlight-dot");
        dot.style.background = color.fill;
        meta.prepend(dot);
        jump.append(meta, document.createTextNode(mark.text));
        jump.onclick = () => {
            annotationDialog.close();
            navigate(rendition => rendition.display(cfi));
        };
        article.append(jump);
        if (mark.note) article.append(element("p", mark.note));
        const actions = element("div", "", "item-actions");
        const edit = element("button", mark.note ? "Edit note" : "Add note");
        edit.onclick = () => {
            annotationDialog.close();
            showNote({ cfi, text: mark.text }, true);
        };
        const remove = element("button", "Delete", "danger");
        remove.onclick = async () => {
            const ok = await confirmAction({
                title: "Delete highlight?",
                message: "Delete this highlight and any attached note?",
                confirmLabel: "Delete",
                theme: appearance.theme
            });
            if (!ok) return;
            active.rendition.annotations.remove(cfi, "highlight");
            delete active.progress.marks[cfi];
            saveLocal(active.item.id, active.progress);
            renderAnnotations();
        };
        const recolor = element("button", "Change color");
        recolor.onclick = () => {
            annotationDialog.close();
            chooseHighlight({ cfi, text: mark.text }, true);
        };
        actions.append(edit, recolor, remove);
        article.append(actions);
        return article;
    }) : [element("p", "Highlights and notes for this book will appear here.")]));
}

function openAnnotations() {
    if (!active || busy) return;
    annotationDialog.dataset.theme = appearance.theme;
    renderAnnotations();
    annotationDialog.showModal();
}

byId("annotations").onclick = openAnnotations;
byId("export-annotations").onclick = async () => {
    const lines = annotationRows().map(([cfi, mark]) => {
        const quote = mark.text.split("\n").map(line => `> ${line}`).join("\n");
        return [`## ${annotationChapter(cfi)}`, quote, mark.note].filter(Boolean).join("\n\n");
    });
    try {
        await navigator.clipboard.writeText([`# ${active.item.title}`, ...lines].join("\n\n"));
        annotationDialog.close();
        notify("Annotations copied as Markdown.");
    } catch { notify("Couldn’t copy annotations."); }
};

byId("import").onclick = () => { if (!busy) byId("import-dialog").showModal(); };
byId("import-file").onclick = () => {
    byId("import-dialog").close();
    byId("file").click();
};
byId("import-folder").onclick = () => {
    if (busy || !window.SteveAndroid) return;
    byId("import-dialog").close();
    busy = true;
    byId("import").disabled = true;
    window.SteveAndroid.pickFolder();
};
byId("file").onchange = event => {
    const file = event.target.files[0];
    event.target.value = "";
    if (file && !busy) importFiles([file]);
};
byId("search-toggle").onclick = () => {
    const search = byId("search");
    search.hidden = !search.hidden;
    byId("search-toggle").setAttribute("aria-expanded", String(!search.hidden));
    if (!search.hidden) search.focus();
    else { search.value = ""; renderLibrary(); }
};
byId("search").oninput = renderLibrary;
byId("back").onclick = () => { if (!busy) closeBook(); };
byId("previous").onclick = () => turn("prev");
byId("next").onclick = () => turn("next");
byId("appearance").onclick = () => showAppearance(aa.hidden);
byId("close-aa").onclick = () => showAppearance(false);
byId("smaller").onclick = () => changeAppearance({ size: Math.max(15, appearance.size - 2) });
byId("larger").onclick = () => changeAppearance({ size: Math.min(39, appearance.size + 2) });
for (const name of ["spacing", "theme", "spread"]) {
    byId(name).onchange = event => changeAppearance({
        [name]: name === "spread" ? event.target.value === "true" : event.target.value
    });
}
byId("bookmark").onclick = () => {
    if (!active?.progress.cfi || busy) return;
    const progress = active.progress;
    progress.bookmark = progress.bookmark === progress.cfi ? null : progress.cfi;
    saveLocal(active.item.id, progress);
    updateChrome(active);
    notify(progress.bookmark ? "Passage bookmarked." : "Bookmark removed.");
};
byId("chapters").onclick = () => {
    if (!active || busy) return;
    const links = active.toc.map(item => {
        const button = element("button", item.label || "Untitled chapter");
        button.style.paddingInlineStart = `${12 + Math.min(3, item.depth) * 16}px`;
        button.onclick = () => {
            byId("contents").close();
            navigate(rendition => rendition.display(item.href));
        };
        return button;
    });
    if (active.progress.bookmark) {
        const bookmark = element("button", "Go to bookmark");
        bookmark.onclick = () => {
            byId("contents").close();
            navigate(rendition => rendition.display(active.progress.bookmark));
        };
        links.unshift(bookmark);
    }
    byId("chapter-list").replaceChildren(...(links.length ? links : [element("p", "No chapters listed.")]));
    byId("contents").showModal();
};
byId("book-search").onclick = () => {
    if (!active || busy) return;
    const dialog = byId("book-search-dialog");
    dialog.dataset.theme = appearance.theme;
    dialog.showModal();
    byId("book-search-input").focus();
};
byId("book-search-form").onsubmit = async event => {
    event.preventDefault();
    if (!active || busy) return;
    const query = byId("book-search-input").value.trim();
    const resultsBox = byId("book-search-results");
    if (!query) {
        resultsBox.replaceChildren();
        return;
    }
    resultsBox.replaceChildren(element("p", "Searching…"));
    const matches = [];
    for (const section of active.book.spine.spineItems) {
        try {
            await section.load(active.book.load.bind(active.book));
            const found = section.find(query) || [];
            for (const hit of found) {
                matches.push(hit);
                if (matches.length >= 100) break;
            }
        } catch {
            // Skip sections that fail to load
        } finally {
            section.unload();
        }
        if (matches.length >= 100) break;
    }
    if (!matches.length) {
        resultsBox.replaceChildren(element("p", `No matches for "${query}".`));
        return;
    }
    resultsBox.replaceChildren(...matches.map(hit => {
        const button = element("button", (hit.excerpt || "").trim() || "Match");
        button.onclick = () => {
            byId("book-search-dialog").close();
            navigate(rendition => rendition.display(hit.cfi));
        };
        return button;
    }));
};
byId("highlight").onclick = () => {
    if (selection && active && !busy) chooseHighlight(selection);
};
byId("note").onclick = () => { if (selection && active && !busy) showNote(selection); };
byId("copy").onclick = async () => {
    if (!selection) return;
    try {
        await navigator.clipboard.writeText(selection.text);
        clearSelection();
        notify("Copied.");
    } catch { notify("Use Copy in Android’s selection menu."); }
};
byId("selection").onmousedown = event => event.preventDefault();
byId("note-dialog").onclose = event => {
    if (event.target.returnValue === "save" && active && notePassage) {
        const note = byId("note-text").value.trim();
        if (note || active.progress.marks?.[notePassage.cfi]) saveMark(notePassage, note);
    }
    notePassage = null;
    event.target.returnValue = "";
    if (noteFromAnnotations) openAnnotations();
    noteFromAnnotations = false;
};
window.readerBack = () => {
    const dialog = dialogs.find(dialog => dialog.open);
    if (dialog) { dialog.close(); return true; }
    if (!aa.hidden) { showAppearance(false); return true; }
    if (!active) return false;
    if (!busy) closeBook();
    return true;
};
window.addEventListener("resize", () => {
    if (active) scheduleResize();
});
document.addEventListener("keydown", event => {
    if (!active || dialogs.some(dialog => dialog.open) || event.target.closest("select,input,textarea")) return;
    if (event.key === "ArrowLeft") turn("prev");
    if (event.key === "ArrowRight") turn("next");
    if (event.key === "Escape") window.readerBack();
});

loadBooks().then(items => {
    books = items;
    renderLibrary();
}).catch(error => {
    console.error(error);
    notify("Couldn’t load the local library.");
});
