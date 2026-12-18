# Builds the Android app (android/TeknikDirektor.apk) from the web build, with no Gradle:
# aapt2 + javac + d8 + zipalign + apksigner from the PC's existing Android tools.
# The app's own signing key lives in android/imza (git-ignored). Losing it means a new version can no
# longer be installed over the old one, so keep a copy somewhere safe.
$ErrorActionPreference = 'Stop'
$root = Split-Path $PSScriptRoot -Parent
$a = "$root\android"
$tools = "$HOME\AndroidAraclari"
$bt = "$tools\sdk\build-tools\36.0.0"
$jar = "$tools\sdk\platforms\android-36\android.jar"
$env:JAVA_HOME = (Get-ChildItem "$tools\jdk" -Directory | Select-Object -First 1).FullName
$bin = "$env:JAVA_HOME\bin"
$utf8 = New-Object Text.UTF8Encoding($false)

function Test-Exit($step) { if ($LASTEXITCODE -ne 0) { throw "$step failed (exit $LASTEXITCODE)" } }

Push-Location $root
try { npm.cmd run build; Test-Exit 'Web build' } finally { Pop-Location }

# Work folder inside android/, removed and rebuilt each time.
$u = "$a\uretim"
if (Test-Path $u) { Remove-Item $u -Recurse -Force -Confirm:$false }
foreach ($d in 'web\assets\web', 'sinif', 'java', 'dex') { New-Item -ItemType Directory -Force "$u\$d" | Out-Null }
# The Android app serves its own files, so the service worker is left out.
Copy-Item "$root\dist\*" "$u\web\assets\web" -Recurse -Exclude 'sw.js'

& "$bt\aapt2.exe" compile --dir "$a\res" -o "$u\res.zip"; Test-Exit 'Resource compile'
& "$bt\aapt2.exe" link -I $jar --manifest "$a\AndroidManifest.xml" --java "$u\java" -o "$u\ham.apk" "$u\res.zip"; Test-Exit 'Resource link'

$java = @(Get-ChildItem "$a\kaynak", "$u\java" -Recurse -Filter *.java | ForEach-Object { '"' + $_.FullName.Replace('\', '/') + '"' })
[IO.File]::WriteAllLines("$u\java.txt", $java, $utf8)
& "$bin\javac.exe" -encoding UTF-8 -nowarn -source 17 -target 17 -classpath $jar -d "$u\sinif" "@$u\java.txt"; Test-Exit 'Java compile'
& "$bin\jar.exe" cf "$u\sinif.jar" -C "$u\sinif" .; Test-Exit 'Class jar'
& "$bt\d8.bat" --release --min-api 29 --lib $jar --output "$u\dex" "$u\sinif.jar"; Test-Exit 'Dex'
& "$bin\jar.exe" uf "$u\ham.apk" -C "$u\dex" classes.dex; Test-Exit 'Add dex'
# jar writes forward-slash paths; aapt2 -A on Windows would write backslashes Android cannot read.
& "$bin\jar.exe" uf "$u\ham.apk" -C "$u\web" assets; Test-Exit 'Add web files'
& "$bt\zipalign.exe" -f 4 "$u\ham.apk" "$u\hizali.apk"; Test-Exit 'Zipalign'

$key = "$a\imza"
if (-not (Test-Path "$key\anahtar.p12")) {
    New-Item -ItemType Directory -Force $key | Out-Null
    $b = New-Object byte[] 24; [Security.Cryptography.RandomNumberGenerator]::Create().GetBytes($b)
    [IO.File]::WriteAllText("$key\parola.txt", ([BitConverter]::ToString($b) -replace '-'), $utf8)
    $env:TD_IMZA = [IO.File]::ReadAllText("$key\parola.txt")
    & "$bin\keytool.exe" -genkeypair -keystore "$key\anahtar.p12" -storetype PKCS12 -storepass:env TD_IMZA -alias teknikdirektor -keyalg RSA -keysize 3072 -validity 10000 -dname 'CN=Teknik Direktor'
    Test-Exit 'Key generation'
}
$out = "$a\TeknikDirektor.apk"
$env:TD_IMZA = [IO.File]::ReadAllText("$key\parola.txt")
try { & "$bt\apksigner.bat" sign --ks "$key\anahtar.p12" --ks-pass env:TD_IMZA --out $out "$u\hizali.apk"; Test-Exit 'Sign' }
finally { $env:TD_IMZA = $null }
& "$bt\apksigner.bat" verify $out; Test-Exit 'Verify signature'

# Every built web file must be in the package.
$names = & "$bin\jar.exe" tf $out
foreach ($f in Get-ChildItem "$root\dist" -Recurse -File | Where-Object Name -ne 'sw.js') {
    $p = 'assets/web/' + $f.FullName.Substring("$root\dist\".Length).Replace('\', '/')
    if ($names -notcontains $p) { throw "Missing from the package: $p" }
}
if ($names -contains 'assets/web/sw.js') { throw 'sw.js must not be packaged' }
"Ready: $out ($([math]::Round((Get-Item $out).Length / 1KB)) KB)"
