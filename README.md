# SteveReader

SteveReader is an offline EPUB reader for Android tablets. The app uses a native Android WebView and system file picker with a bundled epub.js renderer. It stores imported books, reading positions, and appearance settings on the device.

## Install on your tablet

1. Copy `build/SteveReader.apk` to the tablet.
2. Open the APK in Samsung My Files and follow Android's install prompt.
3. Launch SteveReader and tap **Import EPUB**. Choose a single EPUB or a folder. Folder import copies EPUBs from subfolders too and skips files already in the library.
4. Tap **Continue reading**. Swipe left or right to turn a page. Tap the middle of the page to show or hide the controls, and use **Aa** for size, spacing, theme, and landscape layout.

Long-press an English word and tap **Define** to look it up offline. The APK bundles
Princeton WordNet 3.1, with definitions, synonyms, and common inflections. The
dictionary panel includes the WordNet license. [Princeton WordNet](https://wordnet.princeton.edu/)

Open **Annotations** while reading to jump to highlights, edit notes, or copy them
as Markdown. Choose a color when highlighting, or change it from **Annotations**.
Tap **Listen** to read from the current passage to the end of its chapter using
Android’s text-to-speech voice. Pause, resume, stop, and playback speed are
available in the player. Voice availability depends on the voices installed on
the device.

In the Library, use **New collection** to create a shelf and the **Collections**
button under a book to choose which shelves contain it. Select a shelf and tap
**Delete collection** to remove the grouping while keeping its books.

The APK is a debug-signed Android prototype. You can also install it from a computer using [Android Debug Bridge](https://developer.android.com/tools/adb) with a connected, authorized tablet.

```powershell
& "$env:ANDROID_HOME/platform-tools/adb.exe" -d install -r build/SteveReader.apk
```

## Build from source

Use PowerShell 7 on Windows, Node.js with npm, Python 3, JDK 17, Android SDK Platform 35, and Build Tools 35.0.0. Set `ANDROID_HOME` to your SDK folder and put Java, Node.js, and Python on your path.

```powershell
npm ci
./build.ps1
```

The build downloads the original WordNet data from the NLTK mirror on the first run, checks its checksum, and bundles a lookup index alongside the renderer and fonts. The signed APK is written to `build/SteveReader.apk`.
The app targets Android 14 and supports Android 8 or later with an updated Android System WebView.

## Check passage restoration

Import a reflowable EPUB and open it from the Library. Swipe several pages into a chapter, and note a sentence near the top. Increase the font size and change spacing in **Aa**. The sentence should remain on the visible page, although its line and page number may change. Rotate to landscape, then return to the Library and tap **Continue reading**. Repeat after closing and relaunching the app. In landscape, also try **Aa** → **Landscape** → **Two pages**.

Positions are saved as EPUB Canonical Fragment Identifiers (CFIs), which refer to locations in the text. The Library percentage is an estimate based on the current section and its pagination.
