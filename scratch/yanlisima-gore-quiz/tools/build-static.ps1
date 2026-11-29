# Stawa cevrimici demo (GitHub Pages) uretir.
# Kullanim:  powershell -ExecutionPolicy Bypass -File tools\build-static.ps1 -OutDir ..\_site
# Windows PowerShell 5.1 ve PowerShell 7 (GitHub Actions / Linux) ile calisir.
param(
    [string] $OutDir = (Join-Path (Split-Path -Parent $PSScriptRoot) "_site")
)

$ErrorActionPreference = "Stop"
$appDir = Split-Path -Parent $PSScriptRoot
$viewsDir = Join-Path $appDir "views"
$publicDir = Join-Path $appDir "public"
$utf8 = New-Object System.Text.UTF8Encoding($false)

if (Test-Path $OutDir) { Remove-Item $OutDir -Recurse -Force }
New-Item -ItemType Directory -Force $OutDir | Out-Null
$OutDir = (Resolve-Path $OutDir).Path

# Rota -> (sayfa dosyasi, erisim kurali). Kurallar: "" herkes, ack: oturum, auth: oturum+KVKK, student/parent: rol
$routes = [ordered]@{
    ""                     = @("welcome.html", "")
    "ogrenci-giris"        = @("student-login.html", "")
    "ogrenci-kayit"        = @("student-register.html", "")
    "veli-giris"           = @("parent-login.html", "")
    "veli-kayit"           = @("parent-register.html", "")
    "kvkk"                 = @("kvkk.html", "")
    "yasak"                = @("forbidden.html", "")
    "kvkk-onay"            = @("kvkk-ack.html", "ack")
    "profil"               = @("profile.html", "auth")
    "ogrenci"              = @("student-panel.html", "student")
    "ogrenci/karne"        = @("report-card.html", "student")
    "ogrenci/yanlislarim"  = @("mistakes.html", "student")
    "ogrenci/tekrar"       = @("weekly-review.html", "student")
    "ogrenci/asistan"      = @("assistant.html", "student")
    "ogrenci/odak"         = @("focus.html", "student")
    "veli"                 = @("parent-panel.html", "parent")
    "veli/rapor"           = @("weekly-report.html", "parent")
}

function Convert-RootPath {
    param([string] $Path, [string] $Root)
    if (-not $Path.StartsWith("/") -or $Path.StartsWith("//")) { return $Path }
    $q = ""
    $i = $Path.IndexOfAny([char[]]"?#")
    if ($i -ge 0) { $q = $Path.Substring($i); $Path = $Path.Substring(0, $i) }
    $p = $Path.TrimStart("/")
    if ($p -eq "") { return $Root + $q }
    $last = ($p -split "/")[-1]
    if (-not $last.Contains(".") -and -not $p.EndsWith("/")) { $p += "/" }
    return $Root + $p + $q
}

foreach ($route in $routes.Keys) {
    $view = $routes[$route][0]
    $role = $routes[$route][1]
    $depth = if ($route -eq "") { 0 } else { ($route -split "/").Count }
    $root = if ($depth -eq 0) { "./" } else { "../" * $depth }

    $html = [System.IO.File]::ReadAllText((Join-Path $viewsDir $view), $utf8)
    $html = [regex]::Replace($html, '(href|src)="(/[^"]*)"', {
        param($m)
        return $m.Groups[1].Value + '="' + (Convert-RootPath -Path $m.Groups[2].Value -Root $root) + '"'
    })
    $inject = "<meta name=`"stawa-root`" content=`"$root`">`n  <meta name=`"stawa-role`" content=`"$role`">`n  <script src=`"${root}static-shim.js`"></script>"
    $html = $html -replace '<meta charset="UTF-8">', ('<meta charset="UTF-8">' + "`n  " + $inject)

    $targetDir = if ($route -eq "") { $OutDir } else { Join-Path $OutDir ($route.Replace("/", [IO.Path]::DirectorySeparatorChar)) }
    New-Item -ItemType Directory -Force $targetDir | Out-Null
    [System.IO.File]::WriteAllText((Join-Path $targetDir "index.html"), $html, $utf8)
}

# Ortak dosyalar
foreach ($f in @("app.js", "quiz.js", "features.js", "ai-client.js", "reminders.js", "charts.js", "static-shim.js", "favicon.svg")) {
    Copy-Item (Join-Path $publicDir $f) (Join-Path $OutDir $f)
}
$css = [System.IO.File]::ReadAllText((Join-Path $publicDir "styles.css"), $utf8)
$css = $css.Replace('url("/fonts/', 'url("fonts/')
[System.IO.File]::WriteAllText((Join-Path $OutDir "styles.css"), $css, $utf8)

New-Item -ItemType Directory -Force (Join-Path $OutDir "fonts") | Out-Null
Copy-Item (Join-Path $publicDir "fonts/*.woff2") (Join-Path $OutDir "fonts")
New-Item -ItemType Directory -Force (Join-Path $OutDir "data") | Out-Null
Copy-Item (Join-Path $appDir "data/seed.json") (Join-Path $OutDir "data/seed.json")

# Bulunamayan adreslerde ana sayfaya don
[System.IO.File]::WriteAllText((Join-Path $OutDir "404.html"), "<!DOCTYPE html><meta charset=`"UTF-8`"><title>Stawa</title><script>var p=location.pathname.split('/');location.replace((location.hostname.endsWith('github.io')&&p[1]?'/'+p[1]+'/':'/'));</script>", $utf8)
[System.IO.File]::WriteAllText((Join-Path $OutDir ".nojekyll"), "", $utf8)

$count = (Get-ChildItem $OutDir -Recurse -File).Count
Write-Host "Cevrimici demo hazir: $OutDir ($count dosya)"
