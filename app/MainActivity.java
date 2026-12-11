package com.stevereader.app;

import android.app.Activity;
import android.content.Intent;
import android.graphics.Color;
import android.net.Uri;
import android.os.Bundle;
import android.database.Cursor;
import android.provider.DocumentsContract;
import android.provider.DocumentsContract.Document;
import android.speech.tts.TextToSpeech;
import android.speech.tts.UtteranceProgressListener;
import android.webkit.*;
import android.view.View;
import java.io.IOException;
import java.util.ArrayDeque;
import java.util.Collections;
import java.util.HashSet;
import java.util.Locale;
import java.util.UUID;
import java.util.concurrent.ConcurrentHashMap;
import org.json.JSONArray;
import org.json.JSONObject;

public class MainActivity extends Activity {
    private static final int PICK_EPUB = 1;
    private static final int PICK_FOLDER = 2;
    private static final String HOST = "reader.stevereader.invalid";
    private ValueCallback<Uri[]> picker;
    private WebView reader;
    private TextToSpeech speech;
    private boolean speechReady;
    private final ConcurrentHashMap<String, Uri> folderBooks = new ConcurrentHashMap<>();

    private final class ReaderActions {
        @JavascriptInterface public void pickFolder() {
            runOnUiThread(() -> {
                try {
                    startActivityForResult(new Intent(Intent.ACTION_OPEN_DOCUMENT_TREE)
                        .addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION), PICK_FOLDER);
                } catch (android.content.ActivityNotFoundException e) {
                    sendFolderResult(null);
                }
            });
        }

        @JavascriptInterface public void finishFolder() { folderBooks.clear(); }

        @JavascriptInterface public void speak(String text, String id, String language, float rate) {
            runOnUiThread(() -> {
                if (!speechReady || text.length() > TextToSpeech.getMaxSpeechInputLength()) {
                    speechResult(id, false);
                    return;
                }
                Locale locale = Locale.forLanguageTag(language);
                if (locale.getLanguage().isEmpty()) locale = Locale.getDefault();
                if (speech.setLanguage(locale) < TextToSpeech.LANG_AVAILABLE) {
                    speechResult(id, false);
                    return;
                }
                speech.setSpeechRate(Math.max(.65f, Math.min(1.6f, rate)));
                if (speech.speak(text, TextToSpeech.QUEUE_FLUSH, null, id) == TextToSpeech.ERROR)
                    speechResult(id, false);
            });
        }

        @JavascriptInterface public void stopSpeaking() {
            runOnUiThread(() -> { if (speech != null) speech.stop(); });
        }
    }

    private void speechResult(String id, boolean success) {
        runOnUiThread(() -> reader.evaluateJavascript(
            "window.readerSpeechResult?.(" + JSONObject.quote(id) + "," + success + ")", null));
    }

    private void sendFolderResult(JSONArray files) {
        runOnUiThread(() -> reader.evaluateJavascript(
            "window.readerFolderResult?.(JSON.parse(" +
            JSONObject.quote(files == null ? "null" : files.toString()) + "))", null));
    }

    private void scanFolder(Uri tree) {
        folderBooks.clear();
        JSONArray files = new JSONArray();
        ArrayDeque<String> directories = new ArrayDeque<>();
        HashSet<String> visited = new HashSet<>();
        try {
            directories.add(DocumentsContract.getTreeDocumentId(tree));
            while (!directories.isEmpty()) {
                String current = directories.removeFirst();
                if (!visited.add(current)) continue;
                Uri children = DocumentsContract.buildChildDocumentsUriUsingTree(tree, current);
                String[] columns = {Document.COLUMN_DOCUMENT_ID, Document.COLUMN_DISPLAY_NAME, Document.COLUMN_MIME_TYPE};
                try (Cursor rows = getContentResolver().query(children, columns, null, null, null)) {
                    if (rows == null) throw new IOException("Folder contents unavailable");
                    while (rows.moveToNext()) {
                        String id = rows.getString(0);
                        String name = rows.getString(1);
                        String mime = rows.getString(2);
                        if (Document.MIME_TYPE_DIR.equals(mime)) {
                            directories.add(id);
                        } else if (name != null && ("application/epub+zip".equals(mime) ||
                                name.toLowerCase(Locale.ROOT).endsWith(".epub"))) {
                            String token = "/folder-book-" + UUID.randomUUID();
                            folderBooks.put(token, DocumentsContract.buildDocumentUriUsingTree(tree, id));
                            files.put(new JSONObject().put("name", name).put("url", token));
                        }
                    }
                }
            }
            sendFolderResult(files);
        } catch (Exception e) {
            folderBooks.clear();
            sendFolderResult(null);
        }
    }

    @Override public void onCreate(Bundle state) {
        super.onCreate(state);
        getWindow().setStatusBarColor(Color.rgb(248,245,237));
        getWindow().setNavigationBarColor(Color.rgb(248,245,237));
        getWindow().getDecorView().setSystemUiVisibility(
            View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR | View.SYSTEM_UI_FLAG_LIGHT_NAVIGATION_BAR);
        reader = new WebView(this);
        reader.setBackgroundColor(Color.rgb(248,245,237));
        reader.getSettings().setJavaScriptEnabled(true);
        reader.getSettings().setDomStorageEnabled(true);
        reader.getSettings().setAllowFileAccess(false);
        reader.getSettings().setAllowContentAccess(false);
        reader.addJavascriptInterface(new ReaderActions(), "SteveAndroid");
        speech = new TextToSpeech(this, status -> speechReady = status == TextToSpeech.SUCCESS);
        speech.setOnUtteranceProgressListener(new UtteranceProgressListener() {
            @Override public void onStart(String id) {}
            @Override public void onDone(String id) { speechResult(id, true); }
            @Override public void onError(String id) { speechResult(id, false); }
        });
        if ((getApplicationInfo().flags & android.content.pm.ApplicationInfo.FLAG_DEBUGGABLE) != 0)
            WebView.setWebContentsDebuggingEnabled(true);
        reader.setWebViewClient(new WebViewClient() {
            @Override public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                Uri uri = request.getUrl();
                return !"https".equals(uri.getScheme()) || !HOST.equals(uri.getHost());
            }

            @Override public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
                Uri uri = request.getUrl();
                String path = uri.getPath();
                if ("https".equals(uri.getScheme()) && HOST.equals(uri.getHost())
                    && path != null && path.matches("/[a-zA-Z0-9._-]+") && !path.contains("..")) {
                    Uri book = folderBooks.get(path);
                    if (book != null) {
                        try {
                            return new WebResourceResponse("application/epub+zip", null,
                                getContentResolver().openInputStream(book));
                        } catch (IOException | SecurityException ignored) {}
                    }
                    String mime = path.endsWith(".js") ? "text/javascript" :
                        path.endsWith(".css") ? "text/css" :
                        path.endsWith(".json") ? "application/json" :
                        path.endsWith(".txt") ? "text/plain" :
                        path.endsWith(".woff2") ? "font/woff2" : "text/html";
                    try {
                        return new WebResourceResponse(mime, path.endsWith(".woff2") ? null : "UTF-8",
                            getAssets().open(path.substring(1)));
                    } catch (IOException ignored) {
                        return new WebResourceResponse("text/plain", "UTF-8", 404, "Not Found",
                            Collections.emptyMap(), null);
                    }
                }
                return new WebResourceResponse("text/plain", "UTF-8", 403, "Blocked",
                    Collections.emptyMap(), null);
            }
        });
        reader.setWebChromeClient(new WebChromeClient() {
            @Override public boolean onShowFileChooser(WebView view, ValueCallback<Uri[]> callback,
                    FileChooserParams params) {
                if (picker != null) picker.onReceiveValue(null);
                picker = callback;
                Intent intent = new Intent(Intent.ACTION_OPEN_DOCUMENT);
                intent.addCategory(Intent.CATEGORY_OPENABLE);
                // Some file providers label EPUBs as ZIP or octet-stream.
                intent.setType("*/*");
                try {
                    startActivityForResult(intent, PICK_EPUB);
                } catch (android.content.ActivityNotFoundException e) {
                    picker.onReceiveValue(null);
                    picker = null;
                }
                return true;
            }
        });
        setContentView(reader);
        reader.loadUrl("https://" + HOST + "/index.html");
    }

    @Override protected void onActivityResult(int code, int result, Intent data) {
        super.onActivityResult(code, result, data);
        if (code == PICK_EPUB && picker != null) {
            picker.onReceiveValue(WebChromeClient.FileChooserParams.parseResult(result, data));
            picker = null;
        }
        if (code == PICK_FOLDER) {
            if (result == RESULT_OK && data != null && data.getData() != null) {
                new Thread(() -> scanFolder(data.getData()), "epub-folder-scan").start();
            } else {
                reader.evaluateJavascript("window.readerFolderCancelled?.()", null);
            }
        }
    }

    @Override protected void onDestroy() {
        if (speech != null) speech.shutdown();
        super.onDestroy();
    }

    @Override public void onBackPressed() {
        reader.evaluateJavascript("window.readerBack?.() ?? false", result -> {
            if ("false".equals(result)) super.onBackPressed();
        });
    }
}
