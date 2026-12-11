$ErrorActionPreference = 'Stop'
$PSNativeCommandUseErrorActionPreference = $true
Set-Location $PSScriptRoot

$sdk = $env:ANDROID_HOME
if (!$sdk) { $sdk = $env:ANDROID_SDK_ROOT }
if (!$sdk) { throw 'Set ANDROID_HOME to your Android SDK folder.' }
$platform = Join-Path $sdk 'platforms/android-35/android.jar'
$tools = Join-Path $sdk 'build-tools/35.0.0'
if (!(Test-Path $platform) -or !(Test-Path "$tools/aapt2.exe")) {
    throw 'Install Android SDK Platform 35 and Build Tools 35.0.0.'
}
if (!(Test-Path 'node_modules/epubjs/dist/epub.min.js')) {
    throw 'Run npm ci before building.'
}

$build = Join-Path $PSScriptRoot 'build'
New-Item -ItemType Directory -Force "$build/assets", "$build/classes", "$build/dex" | Out-Null
Copy-Item web/* "$build/assets"
$dictionary = "$build/wordnet31.zip"
if (!(Test-Path $dictionary)) {
    Invoke-WebRequest 'https://raw.githubusercontent.com/nltk/nltk_data/gh-pages/packages/corpora/wordnet31.zip' -OutFile "$dictionary.download"
    Move-Item -LiteralPath "$dictionary.download" -Destination $dictionary
}
if ((Get-FileHash $dictionary).Hash -ne '2A9E7DA7D0C17AD875E4171A4D28AE17AB6969C7D67F1CF0F59D65C66D0FDD37') {
    throw 'WordNet archive checksum mismatch. Replace build/wordnet31.zip with the original WordNet 3.1 archive from the NLTK data repository.'
}
& python scripts/build-dictionary.py $dictionary "$build/assets"
Copy-Item node_modules/epubjs/dist/epub.min.js,node_modules/jszip/dist/jszip.min.js "$build/assets"
Copy-Item node_modules/@fontsource-variable/inter/files/inter-latin-wght-normal.woff2 "$build/assets"
Copy-Item node_modules/@fontsource-variable/source-serif-4/files/source-serif-4-latin-wght-*.woff2 "$build/assets"
Copy-Item node_modules/epubjs/license "$build/assets/epubjs-license.txt"
Copy-Item node_modules/jszip/LICENSE.markdown "$build/assets/jszip-license.txt"
Copy-Item node_modules/@fontsource-variable/inter/LICENSE "$build/assets/inter-license.txt"
Copy-Item node_modules/@fontsource-variable/source-serif-4/LICENSE "$build/assets/source-serif-4-license.txt"

& "$tools/aapt2.exe" compile --dir app/res -o "$build/compiled-res.zip"
& "$tools/aapt2.exe" link -I $platform --manifest app/AndroidManifest.xml -A "$build/assets" --debug-mode -o "$build/resources.apk" "$build/compiled-res.zip"
& javac --release 8 -classpath $platform -d "$build/classes" app/MainActivity.java
& jar cf "$build/classes.jar" -C "$build/classes" .
& "$tools/d8.bat" --lib $platform --min-api 26 --output "$build/dex" "$build/classes.jar"
Push-Location "$build/dex"
try { & "$tools/aapt.exe" add "$build/resources.apk" classes.dex }
finally { Pop-Location }
& "$tools/zipalign.exe" -f 4 "$build/resources.apk" "$build/aligned.apk"

$keystore = "$build/debug.keystore"
if (!(Test-Path $keystore)) {
    & keytool -genkeypair -keystore $keystore -storepass android -keypass android -alias androiddebugkey -keyalg RSA -keysize 2048 -validity 10000 -dname 'CN=SteveReader Debug,O=SteveReader,C=US'
}
& "$tools/apksigner.bat" sign --ks $keystore --ks-pass pass:android --out "$build/Oreader.apk" "$build/aligned.apk"
& "$tools/apksigner.bat" verify "$build/Oreader.apk"
Write-Output "Built $build/Oreader.apk"
