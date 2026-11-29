$ErrorActionPreference = "Stop"

$rootDir = Split-Path -Parent $MyInvocation.MyCommand.Path

# ---------- Ortam degiskenleri: .env dosyasi (yalnizca yerel gelistirme; git'e girmez) ----------
# Sunucuda (Render) degerler panelden ortam degiskeni olarak verilir; .env'deki deger var olanin ustune yazmaz.
$envFile = Join-Path $rootDir ".env"
if (Test-Path $envFile) {
    foreach ($line in [System.IO.File]::ReadAllLines($envFile, [System.Text.Encoding]::UTF8)) {
        $trimmed = $line.Trim()
        if ($trimmed -eq "" -or $trimmed.StartsWith("#") -or -not $trimmed.Contains("=")) { continue }
        $idx = $trimmed.IndexOf("=")
        $k = $trimmed.Substring(0, $idx).Trim()
        $v = $trimmed.Substring($idx + 1).Trim().Trim('"').Trim("'")
        if ($k -and -not [Environment]::GetEnvironmentVariable($k)) { [Environment]::SetEnvironmentVariable($k, $v) }
    }
}

$isHosted = [bool]$env:PORT   # Render gibi barindirma servisleri PORT verir
$port = 8765
if ($env:STAWA_PORT) { $port = [int]$env:STAWA_PORT }
if ($env:PORT) { $port = [int]$env:PORT }

$appDataDir = Join-Path $rootDir "data"
$seedPath = Join-Path $appDataDir "seed.json"
# Calisma verisi ayri bir klasorde tutulabilir (Render kalici diski: /var/data)
$dataDir = if ($env:STAWA_DATA_DIR) { $env:STAWA_DATA_DIR } else { $appDataDir }
if (-not (Test-Path $dataDir)) { New-Item -ItemType Directory -Force $dataDir | Out-Null }
$dbPath = Join-Path $dataDir "db.json"
# Ogrencilerin yukledigi hedef fotograflari (git disinda, veri klasorunde)
$uploadsDir = Join-Path $dataDir "uploads"
if (-not (Test-Path $uploadsDir)) { New-Item -ItemType Directory -Force $uploadsDir | Out-Null }
$viewsDir = Join-Path $rootDir "views"
$publicDir = Join-Path $rootDir "public"

# ---------- Yapay zeka saglayicisi ----------
# AI_PROVIDER: groq | ollama | auto (varsayilan: GROQ_API_KEY varsa groq, yoksa ollama)
$groqApiKey = ([string]$env:GROQ_API_KEY).Trim()
if ($groqApiKey -match "BURAYA") { $groqApiKey = "" }   # .env'deki yer tutucu degistirilmediyse yok say
$groqModel = if ($env:GROQ_MODEL) { $env:GROQ_MODEL } else { "openai/gpt-oss-20b" }
$groqBase = if ($env:GROQ_BASE_URL) { $env:GROQ_BASE_URL.TrimEnd("/") } else { "https://api.groq.com/openai/v1" }
$aiProvider = if ($env:AI_PROVIDER) { $env:AI_PROVIDER.ToLowerInvariant() } else { "auto" }
if ($aiProvider -eq "auto") { $aiProvider = if ($groqApiKey) { "groq" } else { "ollama" } }
if ($aiProvider -eq "groq" -and -not $groqApiKey) { $aiProvider = "none" }

# Kullanici basina yapay zeka istek siniri (varsayilan: 10 dakikada 20 istek)
$aiLimitCount = if ($env:AI_RATE_LIMIT) { [int]$env:AI_RATE_LIMIT } else { 20 }
$aiLimitWindowSec = if ($env:AI_RATE_WINDOW_SECONDS) { [int]$env:AI_RATE_WINDOW_SECONDS } else { 600 }
$script:aiHits = @{}

$ollamaBase = if ($env:OLLAMA_BASE_URL) { $env:OLLAMA_BASE_URL.TrimEnd("/") } else { "http://localhost:11434" }
$modelName = "qwen3:4b"
# Dusunme adimi olmayan (instruct) modeller cok daha hizli cevap verir; yukluyse onlari tercih et
if ($env:STAWA_MODEL) {
    $modelName = $env:STAWA_MODEL
} elseif ($aiProvider -eq "ollama") {
    try {
        $installed = @((Invoke-RestMethod -Uri "$ollamaBase/api/tags" -TimeoutSec 3).models | ForEach-Object { $_.name })
        foreach ($candidate in @("qwen3:4b-instruct-2507-q4_K_M", "qwen3:4b-instruct-2507", "qwen3:4b-instruct", "qwen2.5:7b", "qwen2.5:3b", "llama3.2:3b", "qwen3:4b")) {
            if ($installed -contains $candidate) { $modelName = $candidate; break }
        }
    } catch {}
}
$activeModel = if ($aiProvider -eq "groq") { $groqModel } else { $modelName }

function T {
    param([string] $Escaped)
    return [regex]::Unescape($Escaped)
}

function Get-Sha256Hex {
    param([string] $InputText)
    $sha = [System.Security.Cryptography.SHA256]::Create()
    try {
        $bytes = [System.Text.Encoding]::UTF8.GetBytes($InputText)
        $hash = $sha.ComputeHash($bytes)
        return ([System.BitConverter]::ToString($hash) -replace "-", "").ToLowerInvariant()
    } finally {
        $sha.Dispose()
    }
}

function New-PasswordRecord {
    param([string] $PlainPassword)
    $salt = [guid]::NewGuid().ToString("N").Substring(0, 16)
    $hash = Get-Sha256Hex -InputText "$salt`:$PlainPassword"
    return @{ salt = $salt; hash = $hash }
}

function Test-Password {
    param([string] $PlainPassword, [string] $Salt, [string] $ExpectedHash)
    $actual = Get-Sha256Hex -InputText "$Salt`:$PlainPassword"
    return ($actual -eq $ExpectedHash)
}

function Save-Database {
    param($Db)
    $json = $Db | ConvertTo-Json -Depth 12
    # Once gecici dosyaya yaz, sonra yer degistir: yazarken kapanirsa veritabani bozulmaz
    $tmp = "$dbPath.tmp"
    [System.IO.File]::WriteAllText($tmp, $json, [System.Text.Encoding]::UTF8)
    if (Test-Path $dbPath) {
        [System.IO.File]::Replace($tmp, $dbPath, [NullString]::Value)
    } else {
        [System.IO.File]::Move($tmp, $dbPath)
    }
}

function Load-Database {
    $raw = [System.IO.File]::ReadAllText($dbPath, [System.Text.Encoding]::UTF8)
    $db = $raw | ConvertFrom-Json
    return $db
}

# seed.json'daki bir demo kullanicidan kullanici, KVKK onayi ve riza kayitlarini uretir
function New-SeedUserRecords {
    param($SeedUser, $Seed)
    $su = $SeedUser
    $nowIso = (Get-Date).ToString("o")
    $pw = New-PasswordRecord -PlainPassword $su.plainPassword
    $userObj = [ordered]@{
        id = $su.id
        role = $su.role
        firstName = $su.firstName
        lastName = $su.lastName
        passwordSalt = $pw.salt
        passwordHash = $pw.hash
        isDemo = [bool]$su.isDemo
        createdAt = $nowIso
    }
    if ($su.role -eq "student") {
        $userObj["school"] = $su.school
        $userObj["studentNumber"] = $su.studentNumber
        $userObj["gradeLevel"] = $su.gradeLevel
    } else {
        $userObj["email"] = $su.email
        if ($su.role -eq "teacher") {
            $userObj["school"] = $su.school
            $userObj["branch"] = $su.branch
        }
    }
    $ack = $null
    if ($su.hasInitialKvkk) {
        $noticeVer = if ($su.role -eq "student") { $Seed.kvkkNotices.student.version } else { $Seed.kvkkNotices.parent.version }
        $ack = [ordered]@{
            id = "ack_" + $su.id
            userId = $su.id
            role = $su.role
            noticeVersion = $noticeVer
            presentedAt = $nowIso
            acknowledged = $true
            acknowledgedAt = $nowIso
        }
    }
    $consent = [ordered]@{
        userId = $su.id
        aiFeedbackConsent = [bool]$su.aiFeedbackConsent
        learningAnalyticsConsent = [bool]$su.learningAnalyticsConsent
        updatedAt = $nowIso
    }
    return @{ user = $userObj; ack = $ack; consent = $consent }
}

function Initialize-Database {
    if (Test-Path $dbPath) { return }
    $seedRaw = [System.IO.File]::ReadAllText($seedPath, [System.Text.Encoding]::UTF8)
    $seed = $seedRaw | ConvertFrom-Json

    $users = @()
    $kvkkAcks = @()
    $consents = @()
    $nowIso = (Get-Date).ToString("o")

    foreach ($su in @($seed.seedUsers)) {
        $rec = New-SeedUserRecords -SeedUser $su -Seed $seed
        $users += $rec.user
        if ($rec.ack) { $kvkkAcks += $rec.ack }
        $consents += $rec.consent
    }

    $initialDb = [ordered]@{
        kvkkNotices = $seed.kvkkNotices
        consentDefinitions = @($seed.consentDefinitions)
        users = $users
        sessions = @()
        parentLinks = @($seed.parentLinks)
        pairingCodes = @($seed.pairingCodes)
        kvkkAcknowledgements = $kvkkAcks
        consentPreferences = $consents
        schedules = @($seed.schedules)
        notifications = @($seed.notifications)
        quizResults = @($seed.quizResults)
    }

    Save-Database -Db $initialDb
}

function Send-Json {
    param($Context, [int] $StatusCode, $Payload)
    $json = $Payload | ConvertTo-Json -Depth 12 -Compress
    $bytes = [System.Text.Encoding]::UTF8.GetBytes($json)
    $Context.Response.StatusCode = $StatusCode
    $Context.Response.ContentType = "application/json; charset=utf-8"
    $Context.Response.ContentLength64 = $bytes.Length
    $Context.Response.OutputStream.Write($bytes, 0, $bytes.Length)
    $Context.Response.Close()
}

function Send-File {
    param($Context, [int] $StatusCode, [string] $FilePath, [string] $ContentType)
    $bytes = [System.IO.File]::ReadAllBytes($FilePath)
    $Context.Response.StatusCode = $StatusCode
    $Context.Response.ContentType = $ContentType
    $Context.Response.ContentLength64 = $bytes.Length
    $Context.Response.OutputStream.Write($bytes, 0, $bytes.Length)
    $Context.Response.Close()
}

function Send-Redirect {
    param($Context, [string] $Location)
    $Context.Response.StatusCode = 302
    $Context.Response.RedirectLocation = $Location
    $Context.Response.Close()
}

function Read-JsonBody {
    param($Request)
    $reader = New-Object System.IO.StreamReader($Request.InputStream, [System.Text.Encoding]::UTF8)
    $raw = $reader.ReadToEnd()
    $reader.Close()
    if ([string]::IsNullOrWhiteSpace($raw)) { return $null }
    return ($raw | ConvertFrom-Json)
}

function Get-SessionIdFromRequest {
    param($Request)
    $cookieHeader = $Request.Headers["Cookie"]
    if ([string]::IsNullOrWhiteSpace($cookieHeader)) { return $null }
    foreach ($part in ($cookieHeader -split ";")) {
        $trimmed = $part.Trim()
        if ($trimmed.StartsWith("stawa_session=")) {
            return $trimmed.Substring("stawa_session=".Length)
        }
    }
    return $null
}

# HTTPS arkasinda (Render) cerez yalnizca guvenli baglantida gonderilir
$script:requestIsHttps = $false
function Get-CookieSecurity {
    if ($script:requestIsHttps -or $env:STAWA_SECURE_COOKIE -eq "1") { return "; Secure" }
    return ""
}

function Set-SessionCookie {
    param($Response, [string] $SessionId)
    $Response.Headers.Add("Set-Cookie", "stawa_session=$SessionId; Path=/; Max-Age=2592000; HttpOnly; SameSite=Lax" + (Get-CookieSecurity))
}

function Clear-SessionCookie {
    param($Response)
    $Response.Headers.Add("Set-Cookie", "stawa_session=; Path=/; Max-Age=0; HttpOnly; SameSite=Lax" + (Get-CookieSecurity))
}

function Get-AuthUser {
    param($Db, $Request)
    $sid = Get-SessionIdFromRequest -Request $Request
    if ([string]::IsNullOrWhiteSpace($sid)) { return $null }
    $sess = @($Db.sessions) | Where-Object { $_.id -eq $sid } | Select-Object -First 1
    if (-not $sess) { return $null }
    $user = @($Db.users) | Where-Object { $_.id -eq $sess.userId } | Select-Object -First 1
    return $user
}

function Has-KvkkAck {
    param($Db, [string] $UserId)
    $acks = @($Db.kvkkAcknowledgements | Where-Object { $_.userId -eq $UserId -and $_.acknowledged -eq $true })
    return ($acks.Count -gt 0)
}

function Get-SanitizedUser {
    param($User)
    $obj = [ordered]@{
        id = $User.id
        role = $User.role
        firstName = $User.firstName
        lastName = $User.lastName
        isDemo = [bool]$User.isDemo
    }
    if ($User.role -eq "student") {
        $obj["school"] = $User.school
        $obj["studentNumber"] = $User.studentNumber
        $obj["gradeLevel"] = $User.gradeLevel
    } else {
        $obj["email"] = $User.email
        if ($User.role -eq "teacher") {
            $obj["school"] = $User.school
            $obj["branch"] = $User.branch
        }
    }
    return $obj
}

# Rolun ana paneli
function Get-PanelPath {
    param($User)
    switch ([string]$User.role) {
        "parent" { return "/veli" }
        "teacher" { return "/ogretmen" }
        default { return "/ogrenci" }
    }
}

function Get-UserConsent {
    param($Db, [string] $UserId)
    $pref = @($Db.consentPreferences) | Where-Object { $_.userId -eq $UserId } | Select-Object -First 1
    if ($pref) { return $pref }
    return [ordered]@{
        userId = $UserId
        aiFeedbackConsent = $false
        learningAnalyticsConsent = $false
        updatedAt = $null
    }
}

function New-SessionForUser {
    param($Db, $Response, [string] $UserId)
    $sid = [guid]::NewGuid().ToString("N")
    $sessList = [System.Collections.ArrayList]@($Db.sessions)
    [void]$sessList.Add([ordered]@{
        id = $sid
        userId = $UserId
        createdAt = (Get-Date).ToString("o")
    })
    $Db.sessions = @($sessList)
    Save-Database -Db $Db
    Set-SessionCookie -Response $Response -SessionId $sid
}

function Clean-AiText {
    param([string] $Text)
    if ([string]::IsNullOrWhiteSpace($Text)) { return "" }
    $cleaned = $Text
    if ($cleaned -match "</think>") {
        $parts = $cleaned -split "</think>"
        $cleaned = $parts[$parts.Length - 1]
    }
    $cleaned = [regex]::Replace($cleaned, "<think>[\s\S]*?</think>", "")
    return $cleaned.Trim()
}

# ---------- Yeni tablolar: eski db.json dosyalarina seed'den eklenir ----------
function Convert-SeedRelativeDates {
    param($Items)
    $out = @()
    foreach ($it in @($Items)) {
        if ($null -eq $it) { continue }
        $names = $it.PSObject.Properties.Name
        if ($names -contains "daysAgo") {
            $it | Add-Member -NotePropertyName date -NotePropertyValue ((Get-Date).Date.AddHours(17).AddDays(-[int]$it.daysAgo).ToString("o")) -Force
        }
        if ($names -contains "learnedDaysAgo") {
            $it | Add-Member -NotePropertyName learnedAt -NotePropertyValue ((Get-Date).Date.AddHours(18).AddDays(-[int]$it.learnedDaysAgo).ToString("o")) -Force
        }
        $out += $it
    }
    return ,$out
}

function Ensure-DbExtensions {
    $db = Load-Database
    $seed = [System.IO.File]::ReadAllText($seedPath, [System.Text.Encoding]::UTF8) | ConvertFrom-Json
    $changed = $false
    foreach ($key in @("exams", "mistakes", "focusSettings", "focusSessions", "appPolicies", "reviewLog", "studyStarts", "aiUsage", "teacherStudents", "goals", "targetSchools", "targetPrograms", "presentations", "teacherAlerts")) {
        if (-not ($db.PSObject.Properties.Name -contains $key)) {
            $items = Convert-SeedRelativeDates -Items $seed.$key
            $db | Add-Member -NotePropertyName $key -NotePropertyValue @($items)
            $changed = $true
        }
    }
    # Aydinlatma metni surumu degistiyse (ornegin bulut yapay zeka eklendi) yeni metni ve riza tanimlarini yukle
    if ([string]$db.kvkkNotices.student.version -ne [string]$seed.kvkkNotices.student.version) {
        $db.kvkkNotices = $seed.kvkkNotices
        $db.consentDefinitions = @($seed.consentDefinitions)
        $changed = $true
    }
    # Sonradan seed'e eklenen demo kayitlari (yeni ogretmen, yeni ornek yanlislar...) eski veritabanlarina da ekle.
    # Var olan kayitlara dokunulmaz; yalnizca kimligi olmayanlar eklenir.
    foreach ($su in @($seed.seedUsers)) {
        if (@($db.users | Where-Object { $_.id -eq $su.id }).Count -gt 0) { continue }
        $rec = New-SeedUserRecords -SeedUser $su -Seed $seed
        $db.users = @(@($db.users) + $rec.user)
        if ($rec.ack) { $db.kvkkAcknowledgements = @(@($db.kvkkAcknowledgements) + $rec.ack) }
        $db.consentPreferences = @(@($db.consentPreferences) + $rec.consent)
        $changed = $true
    }
    foreach ($key in @("mistakes", "exams", "teacherStudents", "reviewLog", "goals", "focusSessions")) {
        $have = @{}; foreach ($x in @($db.$key)) { if ($x) { $have[[string]$x.id] = $x } }
        $missing = @(@($seed.$key) | Where-Object { $_ -and -not $have.ContainsKey([string]$_.id) })
        if ($missing.Count -gt 0) {
            $converted = Convert-SeedRelativeDates -Items $missing
            $merged = [System.Collections.ArrayList]@($db.$key | Where-Object { $_ })
            foreach ($item in $converted) { [void]$merged.Add($item) }
            $db.$key = @($merged)
            $changed = $true
        }
        # Eski kayitlara yeni alan (yanilgi etiketi) eklenmisse tamamla
        if ($key -eq "mistakes") {
            foreach ($sm in @($seed.mistakes)) {
                $cur = $have[[string]$sm.id]
                if ($cur -and $sm.misconceptionLabel -and -not ($cur.PSObject.Properties.Name -contains "misconceptionLabel")) {
                    $cur | Add-Member -NotePropertyName misconceptionLabel -NotePropertyValue $sm.misconceptionLabel -Force
                    $changed = $true
                }
            }
        }
    }
    foreach ($sc in @($seed.pairingCodes)) {
        $cur = @($db.pairingCodes) | Where-Object { $_.code -eq $sc.code } | Select-Object -First 1
        if ($cur -and $sc.teacherId -and -not ($cur.PSObject.Properties.Name -contains "teacherId")) {
            $cur | Add-Member -NotePropertyName teacherId -NotePropertyValue $sc.teacherId -Force
            $changed = $true
        }
    }
    if ($changed) { Save-Database -Db $db }
}

function Require-Role {
    param($Db, $Context, [string] $Role)
    $u = Get-AuthUser -Db $Db -Request $Context.Request
    if (-not $u) { Send-Json -Context $Context -StatusCode 401 -Payload @{ ok = $false; error = "Oturum gerekli." }; return $null }
    if ($u.role -ne $Role) { Send-Json -Context $Context -StatusCode 403 -Payload @{ ok = $false; error = (T "Yetkisiz eri\u015Fim.") }; return $null }
    if (-not (Has-KvkkAck -Db $Db -UserId $u.id)) { Send-Json -Context $Context -StatusCode 403 -Payload @{ ok = $false; error = "KVKK onayi gerekli." }; return $null }
    return $u
}

function Test-ParentLink {
    param($Db, [string] $ParentId, [string] $StudentId)
    return (@($Db.parentLinks | Where-Object { $_.parentId -eq $ParentId -and $_.studentId -eq $StudentId }).Count -gt 0)
}

# ---------- Hatirlaticilar: zamanlayici yok; uygulama acikken her istekte o anki duruma gore hesaplanir ----------
function Get-AppTimeZone {
    $ids = @()
    if ($env:STAWA_TIMEZONE) { $ids += $env:STAWA_TIMEZONE }
    $ids += @("Europe/Istanbul", "Turkey Standard Time")
    foreach ($id in $ids) { try { return [TimeZoneInfo]::FindSystemTimeZoneById($id) } catch {} }
    return [TimeZoneInfo]::CreateCustomTimeZone("TR", [TimeSpan]::FromHours(3), "TR", "TR")
}
$script:appTz = Get-AppTimeZone

function Get-LocalNow { return [TimeZoneInfo]::ConvertTime([DateTimeOffset]::UtcNow, $script:appTz) }

function ConvertTo-LocalTime {
    param($Value)
    if ($null -eq $Value -or "$Value" -eq "") { return $null }
    try {
        if ($Value -is [datetime]) { $dto = [DateTimeOffset]$Value }
        else { $dto = [DateTimeOffset]::Parse([string]$Value, [Globalization.CultureInfo]::InvariantCulture) }
        return [TimeZoneInfo]::ConvertTime($dto, $script:appTz)
    } catch { return $null }
}

# "18:00 - 18:30" -> bugunun 18:00 ve 18:30'u (uygulama saat diliminde)
function Get-ScheduleWindow {
    param($Schedule, $Now)
    $m = [regex]::Match([string]$Schedule.timeRange, '(\d{1,2}):(\d{2})\s*-\s*(\d{1,2}):(\d{2})')
    if (-not $m.Success) { return $null }
    $day = $Now.Date
    $start = New-Object DateTimeOffset ($day.AddHours([int]$m.Groups[1].Value).AddMinutes([int]$m.Groups[2].Value)), $Now.Offset
    $end = New-Object DateTimeOffset ($day.AddHours([int]$m.Groups[3].Value).AddMinutes([int]$m.Groups[4].Value)), $Now.Offset
    return @{ start = $start; end = $end }
}

# Ogrenci bu oturuma basladi mi? (teste/odaga basladi ya da sonuc kaydetti)
function Test-StudyStarted {
    param($Db, [string] $StudentId, $Window)
    $from = $Window.start.AddMinutes(-30); $to = $Window.end
    $events = @()
    $events += @($Db.studyStarts | Where-Object { $_.studentId -eq $StudentId } | ForEach-Object { $_.date })
    $events += @($Db.focusSessions | Where-Object { $_.studentId -eq $StudentId } | ForEach-Object { $_.date })
    $events += @($Db.quizResults | Where-Object { $_.studentId -eq $StudentId } | ForEach-Object { $_.completedAt })
    foreach ($e in $events) {
        $t = ConvertTo-LocalTime -Value $e
        if ($t -and $t -ge $from -and $t -le $to) { return $true }
    }
    return $false
}

# Bugunku calisma oturumlarinin durumu: upcoming / due / started / late / done
function Get-StudyReminders {
    param($Db, [string] $StudentId)
    $now = Get-LocalNow
    $st = @($Db.users) | Where-Object { $_.id -eq $StudentId } | Select-Object -First 1
    $items = @()
    foreach ($sch in @($Db.schedules | Where-Object { $_.studentId -eq $StudentId -and $_.type -eq "study" })) {
        $w = Get-ScheduleWindow -Schedule $sch -Now $now
        if (-not $w) { continue }
        $mins = [int][Math]::Floor(($w.start - $now).TotalMinutes)
        $started = Test-StudyStarted -Db $Db -StudentId $StudentId -Window $w
        $state = "upcoming"
        if ($started) { $state = "started" }
        elseif ($now -gt $w.end) { $state = "missed" }
        elseif ($mins -le -10) { $state = "late" }
        elseif ($mins -le 0) { $state = "due" }
        $items += [ordered]@{
            scheduleId = $sch.id
            studentId = $StudentId
            studentName = $(if ($st) { $st.firstName } else { "" })
            title = $sch.title
            subject = $sch.subject
            start = $w.start.ToString("HH:mm")
            minutesUntil = $mins
            state = $state
            day = $now.ToString("yyyyMMdd")
        }
    }
    return $items
}

# 10 dakikayi gecen gecikmeler icin veliye tek seferlik bildirim kaydi olustur
function Update-LateNotifications {
    param($Db, [string] $StudentId)
    $changed = $false
    foreach ($it in @(Get-StudyReminders -Db $Db -StudentId $StudentId)) {
        if ($it.state -ne "late" -and $it.state -ne "missed") { continue }
        $nid = "late_" + $it.scheduleId + "_" + $it.day
        if (@($Db.notifications | Where-Object { $_.id -eq $nid }).Count -gt 0) { continue }
        $list = [System.Collections.ArrayList]@($Db.notifications)
        [void]$list.Add([ordered]@{
            id = $nid
            studentId = $StudentId
            title = (T "\u00C7al\u0131\u015Fma oturumu ba\u015Flamad\u0131")
            message = $it.studentName + " " + $it.start + " " + [string]$it.subject + (T " \u00E7al\u0131\u015Fma oturumuna 10 dakika ge\u00E7mesine ra\u011Fmen ba\u015Flamad\u0131.")
            createdAt = (Get-LocalNow).ToString("o")
            type = "late"
        })
        $Db.notifications = @($list)
        $changed = $true
    }
    if ($changed) { Save-Database -Db $Db }
}

function Serve-RolePage {
    param($Context, $Db, [string] $Role, [string] $View, [string] $LoginPath)
    $u = Get-AuthUser -Db $Db -Request $Context.Request
    if (-not $u) { Send-Redirect -Context $Context -Location $LoginPath; return }
    if ($u.role -ne $Role) {
        Send-File -Context $Context -StatusCode 403 -FilePath (Join-Path $viewsDir "forbidden.html") -ContentType "text/html; charset=utf-8"
        return
    }
    if (-not (Has-KvkkAck -Db $Db -UserId $u.id)) { Send-Redirect -Context $Context -Location "/kvkk-onay"; return }
    Send-File -Context $Context -StatusCode 200 -FilePath (Join-Path $viewsDir $View) -ContentType "text/html; charset=utf-8"
}

$rolePages = @{
    "/ogrenci/karne"       = @("student", "report-card.html", "/ogrenci-giris")
    "/ogrenci/yanlislarim" = @("student", "mistakes.html", "/ogrenci-giris")
    "/ogrenci/tekrar"      = @("student", "weekly-review.html", "/ogrenci-giris")
    "/ogrenci/asistan"     = @("student", "assistant.html", "/ogrenci-giris")
    "/ogrenci/odak"        = @("student", "focus.html", "/ogrenci-giris")
    "/ogrenci/hedeflerim"  = @("student", "goals.html", "/ogrenci-giris")
    "/ogrenci/sunum"       = @("student", "presentation.html", "/ogrenci-giris")
    "/veli/rapor"          = @("parent", "weekly-report.html", "/veli-giris")
    "/ogretmen"            = @("teacher", "teacher-panel.html", "/ogretmen-giris")
}

# Ogretmenin sinifindaki ogrenci kimlikleri
function Get-TeacherStudentIds {
    param($Db, [string] $TeacherId)
    return @($Db.teacherStudents | Where-Object { $_.teacherId -eq $TeacherId } | ForEach-Object { [string]$_.studentId })
}

# ---------- Rozetler ve sinif siralamasi ----------
# Calisma rozetleri: toplam odak dakikasi arttikca kazanilir (kalici).
# Tekrar rozetleri: son 7 gundeki tekrar sayisina gore (haftalik).
$script:studyBadgeDefs = @(
    @{ key = "study_60";   need = 60;   name = (T "\u0130lk Saat");      note = (T "1 saat \u00E7al\u0131\u015Fma") }
    @{ key = "study_180";  need = 180;  name = (T "Odak Filizi");     note = (T "3 saat \u00E7al\u0131\u015Fma") }
    @{ key = "study_600";  need = 600;  name = (T "Odak Y\u0131ld\u0131z\u0131");     note = (T "10 saat \u00E7al\u0131\u015Fma") }
    @{ key = "study_1500"; need = 1500; name = (T "Odak Ustas\u0131");     note = (T "25 saat \u00E7al\u0131\u015Fma") }
    @{ key = "study_3000"; need = 3000; name = (T "Odak Efsanesi");   note = (T "50 saat \u00E7al\u0131\u015Fma") }
)
$script:reviewBadgeDefs = @(
    @{ key = "review_3";  need = 3;  name = (T "Tekrar \u00C7\u0131ra\u011F\u0131");     note = (T "Haftada 3 tekrar") }
    @{ key = "review_7";  need = 7;  name = (T "Tekrar Ustas\u0131");     note = (T "Haftada 7 tekrar") }
    @{ key = "review_12"; need = 12; name = (T "Tekrar \u015Eampiyonu");  note = (T "Haftada 12 tekrar") }
    @{ key = "review_20"; need = 20; name = (T "Tekrar Efsanesi");   note = (T "Haftada 20 tekrar") }
)

function Get-AgeDays {
    param($Value, $Today)
    $t = ConvertTo-LocalTime -Value $Value
    if (-not $t) { return -1 }
    return [int]($Today - $t.Date).TotalDays
}

function Get-StudentBadgeSummary {
    param($Db, [string] $StudentId)
    $today = (Get-LocalNow).Date
    $total = 0; $week = 0
    foreach ($s in @($Db.focusSessions | Where-Object { $_ -and $_.studentId -eq $StudentId })) {
        $m = [int]$s.minutes
        $total += $m
        $d = Get-AgeDays -Value $s.date -Today $today
        if ($d -ge 0 -and $d -lt 7) { $week += $m }
    }
    $reviews = 0
    foreach ($r in @($Db.reviewLog | Where-Object { $_ -and $_.studentId -eq $StudentId })) {
        $d = Get-AgeDays -Value $r.date -Today $today
        if ($d -ge 0 -and $d -lt 7) { $reviews++ }
    }
    $badges = @()
    foreach ($b in $script:studyBadgeDefs) { $badges += [ordered]@{ key = $b.key; group = "study"; name = $b.name; note = $b.note; need = $b.need; earned = ($total -ge $b.need) } }
    foreach ($b in $script:reviewBadgeDefs) { $badges += [ordered]@{ key = $b.key; group = "review"; name = $b.name; note = $b.note; need = $b.need; earned = ($reviews -ge $b.need) } }
    $count = @($badges | Where-Object { $_.earned }).Count
    return [ordered]@{ totalMinutes = $total; weekMinutes = $week; weekReviews = $reviews; count = $count; badges = $badges }
}

# Sinif arkadaslari: ayni ogretmene bagli ogrenciler; ogretmen yoksa ayni okul ve sinif
function Get-ClassmateIds {
    param($Db, [string] $StudentId)
    $tids = @($Db.teacherStudents | Where-Object { $_.studentId -eq $StudentId } | ForEach-Object { [string]$_.teacherId })
    if ($tids.Count -gt 0) {
        $ids = @($Db.teacherStudents | Where-Object { $tids -contains [string]$_.teacherId } | ForEach-Object { [string]$_.studentId })
        return @($ids | Select-Object -Unique)
    }
    $me = @($Db.users) | Where-Object { $_.id -eq $StudentId } | Select-Object -First 1
    if (-not $me) { return @($StudentId) }
    return @(@($Db.users) | Where-Object { $_.role -eq "student" -and [string]$_.school -eq [string]$me.school -and [string]$_.gradeLevel -eq [string]$me.gradeLevel } | ForEach-Object { [string]$_.id })
}

# Siralama: once rozet sayisi, esitse bu haftaki calisma dakikasi. Ad yalnizca "Ad S." olarak gorunur.
function Get-BadgeLeaderboard {
    param($Db, [string[]] $StudentIds, [string] $MeId = "")
    $rows = @()
    foreach ($sid in $StudentIds) {
        $st = @($Db.users) | Where-Object { $_.id -eq $sid -and $_.role -eq "student" } | Select-Object -First 1
        if (-not $st) { continue }
        $sum = Get-StudentBadgeSummary -Db $Db -StudentId $sid
        $initial = ""
        if ([string]$st.lastName) { $initial = " " + ([string]$st.lastName).Substring(0, 1) + "." }
        $rows += [pscustomobject]@{ studentId = $sid; name = ([string]$st.firstName + $initial); badges = $sum.count; weekMinutes = $sum.weekMinutes; me = ($sid -eq $MeId) }
    }
    $sorted = @($rows | Sort-Object -Property @{ Expression = "badges"; Descending = $true }, @{ Expression = "weekMinutes"; Descending = $true }, @{ Expression = "name"; Descending = $false })
    $out = @(); $rank = 0; $prevKey = ""
    for ($i = 0; $i -lt $sorted.Count; $i++) {
        $r = $sorted[$i]
        $k = [string]$r.badges + "|" + [string]$r.weekMinutes
        if ($k -ne $prevKey) { $rank = $i + 1; $prevKey = $k }
        $out += [ordered]@{ rank = $rank; studentId = $(if ($MeId) { $null } else { $r.studentId }); name = $r.name; badges = $r.badges; weekMinutes = $r.weekMinutes; me = $r.me }
    }
    return $out
}

# Tek kullanimlik veli eslestirme kodu: OGR-XXXX-XXXX (karisabilen 0/O, 1/I harfleri yok)
function New-PairingCodeValue {
    param($Db)
    $chars = "ABCDEFGHJKLMNPRSTUVYZ23456789".ToCharArray()
    $rng = [System.Security.Cryptography.RandomNumberGenerator]::Create()
    for ($try = 0; $try -lt 20; $try++) {
        $bytes = New-Object byte[] 8; $rng.GetBytes($bytes)
        $s = -join ($bytes | ForEach-Object { $chars[$_ % $chars.Length] })
        $code = "OGR-" + $s.Substring(0, 4) + "-" + $s.Substring(4, 4)
        if (@($Db.pairingCodes | Where-Object { $_.code -eq $code }).Count -eq 0) { return $code }
    }
    throw "Kod uretilemedi"
}

$allowedAppKeys = @("calculator", "notes", "dictionary", "mistakes", "assistant", "music", "video", "games", "social")

# ---------- Yapay zeka istekleri arka planda calisir; sunucu beklerken donmaz ----------
# Saglayicilar: Groq (bulut, OpenAI uyumlu API) ve Ollama (yerel). Anahtar yalnizca sunucuda kalir;
# tarayiciya, API yanitlarina ve kayitlara yazilmaz.
$script:pendingAi = New-Object System.Collections.ArrayList

$aiWorker = {
    param($provider, $url, $body, $apiKey, $timeoutSec)
    $attempt = 0
    $maxAttempts = 2   # kontrollu yeniden deneme: zaman asimi, ag ve 5xx hatalarinda bir kez daha
    while ($true) {
        $attempt++
        try {
            $bytes = [System.Text.Encoding]::UTF8.GetBytes($body)
            $headers = @{}
            if ($apiKey) { $headers["Authorization"] = "Bearer $apiKey" }
            # Cevabi her zaman UTF-8 olarak coz (charset belirtilmeyen yanitlarda Turkce karakterler bozulmasin)
            $resp = Invoke-WebRequest -UseBasicParsing -Uri $url -Method Post -Headers $headers -ContentType "application/json; charset=utf-8" -Body $bytes -TimeoutSec $timeoutSec
            $r = [System.Text.Encoding]::UTF8.GetString($resp.RawContentStream.ToArray()) | ConvertFrom-Json
            $content = if ($provider -eq "groq") { [string]$r.choices[0].message.content } else { [string]$r.message.content }
            return [pscustomobject]@{ ok = $true; content = $content; kind = "ok"; status = 200 }
        } catch {
            $status = 0
            $retryAfter = 0
            try { if ($_.Exception.Response) { $status = [int]$_.Exception.Response.StatusCode } } catch {}
            try {
                $h = $_.Exception.Response.Headers
                if ($h -and $h.RetryAfter -and $h.RetryAfter.Delta) { $retryAfter = [int]$h.RetryAfter.Delta.TotalSeconds }
                elseif ($h -and $h["Retry-After"]) { $retryAfter = [int]$h["Retry-After"] }
            } catch {}
            $kind = "unavailable"
            if ($status -eq 429) { $kind = "quota" }
            elseif ($status -eq 401 -or $status -eq 403) { $kind = "auth" }
            elseif ($status -eq 0) { $kind = "timeout" }
            $retryable = ($status -eq 0 -or $status -ge 500)
            if ($retryable -and $attempt -lt $maxAttempts) { Start-Sleep -Milliseconds 1500; continue }
            # Kota (429): Groq'un soyledigi sure kisaysa (dakikalik token siniri genelde saniyeler icinde acilir) bekle ve bir kez dene
            if ($status -eq 429 -and $attempt -lt $maxAttempts) {
                $wait = if ($retryAfter -gt 0) { $retryAfter } else { 2 }
                if ($wait -le 8) { Start-Sleep -Seconds $wait; continue }
            }
            return [pscustomobject]@{ ok = $false; content = ""; kind = $kind; status = $status; retryAfter = $retryAfter }
        }
    }
}

# Ayni soru/cevap icin uretilen aciklamalar bellekte saklanir: ikinci kisiye aninda ve kota harcamadan gider
$script:aiCache = @{}

function Get-AiCacheKey {
    param([string[]] $Parts)
    return (($Parts | ForEach-Object { ([string]$_).Trim().ToLowerInvariant() }) -join "|")
}

function Start-AiRequest {
    param($Context, [string] $Kind, $Messages, [double] $Temperature = 0.2, [string] $CacheKey = "", [int] $MaxTokens = 512, [switch] $JsonMode)
    if ($aiProvider -eq "groq") {
        # Kisa cevaplar icin 512 yeterli; Groq dakikalik token kotasini bu sinira gore ayirir
        $body = @{
            model = $groqModel
            messages = @($Messages)
            temperature = $Temperature
            max_completion_tokens = $MaxTokens
            reasoning_effort = "low"
            include_reasoning = $false
        }
        if ($JsonMode) { $body.response_format = @{ type = "json_object" } }
        $payload = $body | ConvertTo-Json -Depth 6 -Compress
        $url = "$groqBase/chat/completions"; $key = $groqApiKey; $timeout = $(if ($JsonMode) { 45 } else { 30 })
    } else {
        $body = @{
            model = $modelName
            stream = $false
            keep_alive = "30m"
            options = @{ temperature = $Temperature; num_predict = 2048 }
            messages = @($Messages)
        }
        if ($JsonMode) { $body.format = "json" }
        $payload = $body | ConvertTo-Json -Depth 6 -Compress
        $url = "$ollamaBase/api/chat"; $key = ""; $timeout = 120
    }
    $ps = [PowerShell]::Create()
    [void]$ps.AddScript($aiWorker).AddArgument($aiProvider).AddArgument($url).AddArgument($payload).AddArgument($key).AddArgument($timeout)
    $handle = $ps.BeginInvoke()
    [void]$script:pendingAi.Add(@{ ctx = $Context; kind = $Kind; ps = $ps; handle = $handle; started = [DateTime]::UtcNow; cacheKey = $CacheKey })
}

function Complete-AiRequests {
    if ($script:pendingAi.Count -eq 0) { return }
    foreach ($item in @($script:pendingAi)) {
        if (-not $item.handle.IsCompleted) { continue }
        [void]$script:pendingAi.Remove($item)
        $result = $null
        try {
            $out = $item.ps.EndInvoke($item.handle)
            if ($out -and $out.Count -gt 0) { $result = $out[0] }
        } catch {}
        try { $item.ps.Dispose() } catch {}
        if ($null -eq $item.ctx) { continue }
        $ms = [int]([DateTime]::UtcNow - $item.started).TotalMilliseconds
        try {
            $text = ""
            if ($result -and $result.ok) { $text = Clean-AiText -Text ([string]$result.content) }
            if ($text) {
                Write-Host ("[AI] {0} {1} tamam ({2} ms)" -f $aiProvider, $item.kind, $ms)
                $payload = @{ ok = $true; source = $aiProvider; model = $activeModel }
                if ($item.kind -eq "chat") { $payload.reply = $text } else { $payload.explanation = $text }
                if ($item.cacheKey) {
                    if ($script:aiCache.Count -ge 500) { $script:aiCache.Clear() }
                    $script:aiCache[$item.cacheKey] = @{ text = $text; source = $aiProvider; model = $activeModel }
                }
                Send-Json -Context $item.ctx -StatusCode 200 -Payload $payload
            } else {
                $failKind = if ($result -and $result.kind -and $result.kind -ne "ok") { [string]$result.kind } else { "unavailable" }
                $httpStatus = if ($failKind -eq "quota") { 429 } elseif ($failKind -eq "timeout") { 504 } else { 502 }
                Write-Host ("[AI] {0} {1} basarisiz: {2} (durum {3}, {4} ms)" -f $aiProvider, $item.kind, $failKind, $(if ($result) { $result.status } else { 0 }), $ms) -ForegroundColor Yellow
                $payload = @{ ok = $false; source = "fallback"; reason = $failKind }
                if ($result -and $result.retryAfter) { $payload.retryAfter = [int]$result.retryAfter }
                Send-Json -Context $item.ctx -StatusCode $httpStatus -Payload $payload
            }
        } catch {
            try { $item.ctx.Response.Close() } catch {}
        }
    }
}

# Kullanici basina istek siniri. Veritabaninda tutulur: sunucu yeniden baslasa da sayac korunur
# (kalici disk olan kurulumlarda). Dondurulen deger: beklenecek saniye (0 = izin var).
function Test-AiRateLimit {
    param($Db, [string] $UserId)
    $now = [DateTimeOffset]::UtcNow
    $entry = @($Db.aiUsage) | Where-Object { $_.userId -eq $UserId } | Select-Object -First 1
    if (-not $entry) {
        $list = [System.Collections.ArrayList]@($Db.aiUsage)
        $entry = [pscustomobject]@{ userId = $UserId; times = @() }
        [void]$list.Add($entry)
        $Db.aiUsage = @($list)
    }
    $recent = @()
    foreach ($t in @($entry.times)) {
        $dt = $null
        try { if ($t -is [datetime]) { $dt = [DateTimeOffset]$t } else { $dt = [DateTimeOffset]::Parse([string]$t, [Globalization.CultureInfo]::InvariantCulture) } } catch {}
        if ($dt -and ($now - $dt).TotalSeconds -lt $aiLimitWindowSec) { $recent += $dt }
    }
    if ($recent.Count -ge $aiLimitCount) {
        $oldest = ($recent | Sort-Object | Select-Object -First 1)
        $entry.times = @($recent | ForEach-Object { $_.ToString("o") })
        return [int][Math]::Max(1, [Math]::Ceiling($aiLimitWindowSec - ($now - $oldest).TotalSeconds))
    }
    $entry.times = @(@($recent | ForEach-Object { $_.ToString("o") }) + $now.ToString("o"))
    Save-Database -Db $Db
    return 0
}

# Yapay zeka uc noktalari icin ortak on kontroller. Gecerse kullaniciyi, gecmezse $null dondurur.
function Initialize-AiRequest {
    param($Db, $Context, [string] $CacheKey = "")
    $u = Require-Role -Db $Db -Context $Context -Role "student"
    if (-not $u) { return $null }
    $pref = Get-UserConsent -Db $Db -UserId $u.id
    if (-not $pref.aiFeedbackConsent) {
        Send-Json -Context $Context -StatusCode 403 -Payload @{ ok = $false; source = "consent_required"; reason = "consent_required" }
        return $null
    }
    if ($aiProvider -eq "none") {
        Send-Json -Context $Context -StatusCode 503 -Payload @{ ok = $false; source = "fallback"; reason = "disabled" }
        return $null
    }
    # Onbellekte varsa aninda gonder (kota ve kullanici siniri harcanmaz)
    if ($CacheKey -and $script:aiCache.ContainsKey($CacheKey)) {
        $hit = $script:aiCache[$CacheKey]
        Write-Host "[AI] onbellekten"
        Send-Json -Context $Context -StatusCode 200 -Payload @{ ok = $true; source = $hit.source; model = $hit.model; explanation = $hit.text; cached = $true }
        return $null
    }
    # Demo hesabi bircok kisi ayni anda kullanir: sinir hesap yerine tarayici oturumuna uygulanir
    $limitKey = $u.id
    if ($u.isDemo) { $limitKey = "oturum:" + (Get-SessionIdFromRequest -Request $Context.Request) }
    $wait = Test-AiRateLimit -Db $Db -UserId $limitKey
    if ($wait -gt 0) {
        Send-Json -Context $Context -StatusCode 429 -Payload @{ ok = $false; source = "fallback"; reason = "rate_limit"; retryAfter = $wait }
        return $null
    }
    return $u
}

function Limit-Text {
    param([string] $Text, [int] $Max = 300)
    if ($null -eq $Text) { return "" }
    $t = $Text.Trim()
    if ($t.Length -gt $Max) { $t = $t.Substring(0, $Max) }
    return $t
}

Initialize-Database
Ensure-DbExtensions

# Dinleme adresi. Barindirmada (Render) tum ag arabirimleri; yerelde once ag, izin yoksa yalnizca bu bilgisayar.
$lanMode = $false
try {
    $listener = New-Object System.Net.HttpListener
    $listener.Prefixes.Add("http://+:$port/")
    $listener.Start()
    $lanMode = $true
} catch {
    try { $listener.Close() } catch {}
    if ($isHosted) { Write-Host "HATA: $port portunda dinlenemedi: $($_.Exception.Message)"; exit 1 }
    $listener = New-Object System.Net.HttpListener
    $listener.Prefixes.Add("http://localhost:$port/")
    try {
        $listener.Start()
    } catch {
        Write-Host ""
        Write-Host "HATA: $port numarali port kullanimda. Stawa zaten acik olabilir." -ForegroundColor Red
        Write-Host "Baska bir port icin: set STAWA_PORT=8790 yazip baslat.bat'i yeniden calistirin." -ForegroundColor Red
        try { Read-Host "Kapatmak icin Enter'a basin" | Out-Null } catch {}
        exit 1
    }
}

Write-Host ""
if ($isHosted) {
    Write-Host "Stawa sunucusu calisiyor (port $port)"
} else {
    Write-Host "Stawa sunucusu calisiyor: http://localhost:$port" -ForegroundColor Green
    if ($lanMode) {
        $ips = @()
        try {
            $ips = @(Get-NetIPAddress -AddressFamily IPv4 -ErrorAction Stop | Where-Object { $_.IPAddress -notlike "127.*" -and $_.IPAddress -notlike "169.254.*" } | ForEach-Object { $_.IPAddress })
        } catch {
            try { $ips = @([System.Net.Dns]::GetHostAddresses([System.Net.Dns]::GetHostName()) | Where-Object { $_.AddressFamily -eq "InterNetwork" -and -not $_.ToString().StartsWith("127.") } | ForEach-Object { $_.ToString() }) } catch {}
        }
        foreach ($ip in $ips) { Write-Host "Ayni agdaki telefon ve bilgisayarlardan: http://${ip}:$port" -ForegroundColor Green }
    } else {
        Write-Host "Telefonlardan acmak icin ag-paylasimini-ac.bat dosyasini bir kez calistirin." -ForegroundColor Yellow
    }
}
Write-Host "Veritabani: $dbPath"
if ($aiProvider -eq "groq") {
    Write-Host "Yapay zeka: GroqCloud ($groqModel)"
} elseif ($aiProvider -eq "ollama") {
    $ollamaUp = $false
    try { Invoke-RestMethod -Uri "$ollamaBase/api/version" -TimeoutSec 2 | Out-Null; $ollamaUp = $true } catch {}
    if ($ollamaUp) {
        Write-Host "Yapay zeka: Ollama ($modelName)"
        # Modeli onceden bellege al: ilk "Hatami acikla" istegi beklemesin
        try { Start-AiRequest -Context $null -Kind "warmup" -Messages @(@{ role = "user"; content = "merhaba" }) } catch {}
    } else {
        Write-Host "Yapay zeka kapali: Ollama bulunamadi ve GROQ_API_KEY yok. Kayitli hazir aciklamalar gosterilir." -ForegroundColor Yellow
    }
} else {
    Write-Host "Yapay zeka kapali: AI_PROVIDER=groq ama GROQ_API_KEY tanimli degil. Kayitli hazir aciklamalar gosterilir." -ForegroundColor Yellow
}
if (-not $isHosted) { Write-Host "Kapatmak icin bu pencereyi kapatin." }

try {
    while ($listener.IsListening) {
        $contextTask = $listener.GetContextAsync()
        while (-not $contextTask.Wait(100)) { Complete-AiRequests }
        Complete-AiRequests
        $ctx = $contextTask.Result
        $req = $ctx.Request
        $script:requestIsHttps = ($req.IsSecureConnection -or ([string]$req.Headers["X-Forwarded-Proto"]) -eq "https")
        $res = $ctx.Response
        $path = $req.Url.AbsolutePath
        $method = $req.HttpMethod

        try {
            # Static assets
            if ($method -eq "GET" -and $path -eq "/styles.css") {
                Send-File -Context $ctx -StatusCode 200 -FilePath (Join-Path $publicDir "styles.css") -ContentType "text/css; charset=utf-8"
                continue
            }
            if ($method -eq "GET" -and $path -eq "/app.js") {
                Send-File -Context $ctx -StatusCode 200 -FilePath (Join-Path $publicDir "app.js") -ContentType "application/javascript; charset=utf-8"
                continue
            }
            if ($method -eq "GET" -and $path -eq "/quiz.js") {
                Send-File -Context $ctx -StatusCode 200 -FilePath (Join-Path $publicDir "quiz.js") -ContentType "application/javascript; charset=utf-8"
                continue
            }
            if ($method -eq "GET" -and $path -eq "/charts.js") {
                Send-File -Context $ctx -StatusCode 200 -FilePath (Join-Path $publicDir "charts.js") -ContentType "application/javascript; charset=utf-8"
                continue
            }
            if ($method -eq "GET" -and $path -eq "/reminders.js") {
                Send-File -Context $ctx -StatusCode 200 -FilePath (Join-Path $publicDir "reminders.js") -ContentType "application/javascript; charset=utf-8"
                continue
            }
            if ($method -eq "GET" -and $path -eq "/ai-client.js") {
                Send-File -Context $ctx -StatusCode 200 -FilePath (Join-Path $publicDir "ai-client.js") -ContentType "application/javascript; charset=utf-8"
                continue
            }
            if ($method -eq "GET" -and $path -eq "/features.js") {
                Send-File -Context $ctx -StatusCode 200 -FilePath (Join-Path $publicDir "features.js") -ContentType "application/javascript; charset=utf-8"
                continue
            }
            if ($method -eq "GET" -and $path -match '^/fonts/[a-z0-9-]+\.woff2$') {
                $fontFile = Join-Path (Join-Path $publicDir "fonts") ($path.Substring("/fonts/".Length))
                if (Test-Path $fontFile) {
                    $ctx.Response.Headers.Add("Cache-Control", "public, max-age=604800")
                    Send-File -Context $ctx -StatusCode 200 -FilePath $fontFile -ContentType "font/woff2"
                } else {
                    $res.StatusCode = 404; $res.Close()
                }
                continue
            }
            if ($method -eq "GET" -and $path -eq "/favicon.svg") {
                Send-File -Context $ctx -StatusCode 200 -FilePath (Join-Path $publicDir "favicon.svg") -ContentType "image/svg+xml"
                continue
            }

            # Public HTML pages
            if ($method -eq "GET" -and ($path -eq "/" -or $path -eq "/index.html")) {
                Send-File -Context $ctx -StatusCode 200 -FilePath (Join-Path $viewsDir "welcome.html") -ContentType "text/html; charset=utf-8"
                continue
            }
            if ($method -eq "GET" -and $path -eq "/ogrenci-giris") {
                Send-File -Context $ctx -StatusCode 200 -FilePath (Join-Path $viewsDir "student-login.html") -ContentType "text/html; charset=utf-8"
                continue
            }
            if ($method -eq "GET" -and $path -eq "/ogrenci-kayit") {
                Send-File -Context $ctx -StatusCode 200 -FilePath (Join-Path $viewsDir "student-register.html") -ContentType "text/html; charset=utf-8"
                continue
            }
            if ($method -eq "GET" -and $path -eq "/veli-giris") {
                Send-File -Context $ctx -StatusCode 200 -FilePath (Join-Path $viewsDir "parent-login.html") -ContentType "text/html; charset=utf-8"
                continue
            }
            if ($method -eq "GET" -and $path -eq "/veli-kayit") {
                Send-File -Context $ctx -StatusCode 200 -FilePath (Join-Path $viewsDir "parent-register.html") -ContentType "text/html; charset=utf-8"
                continue
            }
            if ($method -eq "GET" -and $path -eq "/ogretmen-giris") {
                Send-File -Context $ctx -StatusCode 200 -FilePath (Join-Path $viewsDir "teacher-login.html") -ContentType "text/html; charset=utf-8"
                continue
            }
            if ($method -eq "GET" -and $path -eq "/kvkk") {
                Send-File -Context $ctx -StatusCode 200 -FilePath (Join-Path $viewsDir "kvkk.html") -ContentType "text/html; charset=utf-8"
                continue
            }

            $db = Load-Database

            # Protected HTML pages
            if ($method -eq "GET" -and $path -eq "/kvkk-onay") {
                $user = Get-AuthUser -Db $db -Request $req
                if (-not $user) { Send-Redirect -Context $ctx -Location "/"; continue }
                Send-File -Context $ctx -StatusCode 200 -FilePath (Join-Path $viewsDir "kvkk-ack.html") -ContentType "text/html; charset=utf-8"
                continue
            }

            if ($method -eq "GET" -and $path -eq "/ogrenci") {
                $user = Get-AuthUser -Db $db -Request $req
                if (-not $user) { Send-Redirect -Context $ctx -Location "/ogrenci-giris"; continue }
                if ($user.role -ne "student") {
                    Send-File -Context $ctx -StatusCode 403 -FilePath (Join-Path $viewsDir "forbidden.html") -ContentType "text/html; charset=utf-8"
                    continue
                }
                if (-not (Has-KvkkAck -Db $db -UserId $user.id)) {
                    Send-Redirect -Context $ctx -Location "/kvkk-onay"
                    continue
                }
                Send-File -Context $ctx -StatusCode 200 -FilePath (Join-Path $viewsDir "student-panel.html") -ContentType "text/html; charset=utf-8"
                continue
            }

            if ($method -eq "GET" -and $path -eq "/veli") {
                $user = Get-AuthUser -Db $db -Request $req
                if (-not $user) { Send-Redirect -Context $ctx -Location "/veli-giris"; continue }
                if ($user.role -ne "parent") {
                    Send-File -Context $ctx -StatusCode 403 -FilePath (Join-Path $viewsDir "forbidden.html") -ContentType "text/html; charset=utf-8"
                    continue
                }
                if (-not (Has-KvkkAck -Db $db -UserId $user.id)) {
                    Send-Redirect -Context $ctx -Location "/kvkk-onay"
                    continue
                }
                Send-File -Context $ctx -StatusCode 200 -FilePath (Join-Path $viewsDir "parent-panel.html") -ContentType "text/html; charset=utf-8"
                continue
            }

            if ($method -eq "GET" -and $path -eq "/profil") {
                $user = Get-AuthUser -Db $db -Request $req
                if (-not $user) { Send-Redirect -Context $ctx -Location "/"; continue }
                if (-not (Has-KvkkAck -Db $db -UserId $user.id)) {
                    Send-Redirect -Context $ctx -Location "/kvkk-onay"
                    continue
                }
                Send-File -Context $ctx -StatusCode 200 -FilePath (Join-Path $viewsDir "profile.html") -ContentType "text/html; charset=utf-8"
                continue
            }

            if ($method -eq "GET" -and $rolePages.ContainsKey($path)) {
                $pg = $rolePages[$path]
                Serve-RolePage -Context $ctx -Db $db -Role $pg[0] -View $pg[1] -LoginPath $pg[2]
                continue
            }

            # KVKK public notices API
            if ($method -eq "GET" -and $path -eq "/api/kvkk/notices") {
                Send-Json -Context $ctx -StatusCode 200 -Payload @{
                    ok = $true
                    presentedAt = (Get-Date).ToString("o")
                    kvkkNotices = $db.kvkkNotices
                    consentDefinitions = @($db.consentDefinitions)
                }
                continue
            }

            if ($method -eq "PUT" -and $path -eq "/api/kvkk/notice") {
                $body = Read-JsonBody -Request $req
                $targetRole = if ($body.role -eq "parent") { "parent" } else { "student" }
                $notice = $db.kvkkNotices.$targetRole
                foreach ($sec in @($notice.sections)) {
                    $k = $sec.key
                    if ($body.sections.PSObject.Properties.Name -contains $k) {
                        $newVal = [string]$body.sections.$k
                        $sec.value = $newVal
                        $sec.isIncomplete = ($newVal -match "\[TAMAMLANACAK")
                    }
                }
                $notice.updatedAt = (Get-Date).ToString("o")
                Save-Database -Db $db
                Send-Json -Context $ctx -StatusCode 200 -Payload @{ ok = $true; notice = $notice }
                continue
            }

            # Student Auth
            if ($method -eq "POST" -and $path -eq "/api/auth/student/demo") {
                # level=lise -> lise demo ogrencisi (YKS); aksi halde ortaokul demo ogrencisi (LGS)
                $demoBody = Read-JsonBody -Request $req
                $demoId = if ($demoBody -and [string]$demoBody.level -eq "lise") { "stu_deniz" } else { "stu_elif" }
                $demoUser = @($db.users) | Where-Object { $_.id -eq $demoId -and $_.role -eq "student" } | Select-Object -First 1
                if (-not $demoUser) {
                    Send-Json -Context $ctx -StatusCode 404 -Payload @{ ok = $false; error = (T "Demo \u00F6\u011Frenci hesab\u0131 bulunamad\u0131.") }
                    continue
                }
                New-SessionForUser -Db $db -Response $res -UserId $demoUser.id
                $redir = if (Has-KvkkAck -Db $db -UserId $demoUser.id) { "/ogrenci" } else { "/kvkk-onay" }
                Send-Json -Context $ctx -StatusCode 200 -Payload @{ ok = $true; redirectTo = $redir }
                continue
            }

            if ($method -eq "POST" -and $path -eq "/api/auth/student/login") {
                $body = Read-JsonBody -Request $req
                $school = ([string]$body.school).Trim()
                $stNum = ([string]$body.studentNumber).Trim()
                $pw = [string]$body.password
                $matched = @($db.users) | Where-Object {
                    $_.role -eq "student" -and
                    $_.school.ToLowerInvariant() -eq $school.ToLowerInvariant() -and
                    $_.studentNumber -eq $stNum
                } | Select-Object -First 1

                if (-not $matched -or -not (Test-Password -PlainPassword $pw -Salt $matched.passwordSalt -ExpectedHash $matched.passwordHash)) {
                    Send-Json -Context $ctx -StatusCode 401 -Payload @{ ok = $false; error = (T "Okul, \u00F6\u011Frenci numaras\u0131 veya parola hatal\u0131.") }
                    continue
                }
                New-SessionForUser -Db $db -Response $res -UserId $matched.id
                $redir = if (Has-KvkkAck -Db $db -UserId $matched.id) { "/ogrenci" } else { "/kvkk-onay" }
                Send-Json -Context $ctx -StatusCode 200 -Payload @{ ok = $true; redirectTo = $redir }
                continue
            }

            if ($method -eq "POST" -and $path -eq "/api/auth/student/register") {
                $body = Read-JsonBody -Request $req
                $firstName = ([string]$body.firstName).Trim()
                $lastName = ([string]$body.lastName).Trim()
                $school = ([string]$body.school).Trim()
                $stNum = ([string]$body.studentNumber).Trim()
                $gradeLevel = ([string]$body.gradeLevel).Trim()
                $pwPlain = [string]$body.password

                if (-not $body.kvkkAccepted) {
                    Send-Json -Context $ctx -StatusCode 400 -Payload @{ ok = $false; error = (T "KVKK Ayd\u0131nlatma Metni onay\u0131 zorunludur.") }
                    continue
                }
                if ([string]::IsNullOrWhiteSpace($firstName) -or [string]::IsNullOrWhiteSpace($lastName) -or [string]::IsNullOrWhiteSpace($school) -or [string]::IsNullOrWhiteSpace($stNum) -or [string]::IsNullOrWhiteSpace($gradeLevel) -or $pwPlain.Length -lt 4) {
                    Send-Json -Context $ctx -StatusCode 400 -Payload @{ ok = $false; error = (T "T\u00FCm alanlar\u0131 eksiksiz doldurun (parola en az 4 karakter).") }
                    continue
                }

                $dup = @($db.users) | Where-Object {
                    $_.role -eq "student" -and
                    $_.school.ToLowerInvariant() -eq $school.ToLowerInvariant() -and
                    $_.studentNumber -eq $stNum
                } | Select-Object -First 1
                if ($dup) {
                    Send-Json -Context $ctx -StatusCode 409 -Payload @{ ok = $false; error = (T "Bu okul ve \u00F6\u011Frenci numaras\u0131 ile kay\u0131tl\u0131 bir hesap zaten var.") }
                    continue
                }

                $nowIso = (Get-Date).ToString("o")
                $presentedAt = if ([string]::IsNullOrWhiteSpace([string]$body.kvkkPresentedAt)) { $nowIso } else { [string]$body.kvkkPresentedAt }
                $pwRec = New-PasswordRecord -PlainPassword $pwPlain
                $newId = "stu_" + [guid]::NewGuid().ToString("N").Substring(0, 10)

                $newUser = [ordered]@{
                    id = $newId
                    role = "student"
                    firstName = $firstName
                    lastName = $lastName
                    school = $school
                    studentNumber = $stNum
                    gradeLevel = $gradeLevel
                    passwordSalt = $pwRec.salt
                    passwordHash = $pwRec.hash
                    isDemo = $false
                    createdAt = $nowIso
                }

                $usersList = [System.Collections.ArrayList]@($db.users)
                [void]$usersList.Add($newUser)
                $db.users = @($usersList)

                $ackList = [System.Collections.ArrayList]@($db.kvkkAcknowledgements)
                [void]$ackList.Add([ordered]@{
                    id = "ack_" + [guid]::NewGuid().ToString("N").Substring(0, 10)
                    userId = $newId
                    role = "student"
                    noticeVersion = $db.kvkkNotices.student.version
                    presentedAt = $presentedAt
                    acknowledged = $true
                    acknowledgedAt = $nowIso
                })
                $db.kvkkAcknowledgements = @($ackList)

                $consentList = [System.Collections.ArrayList]@($db.consentPreferences)
                [void]$consentList.Add([ordered]@{
                    userId = $newId
                    aiFeedbackConsent = [bool]$body.aiFeedbackConsent
                    learningAnalyticsConsent = [bool]$body.learningAnalyticsConsent
                    updatedAt = $nowIso
                })
                $db.consentPreferences = @($consentList)

                $schedList = [System.Collections.ArrayList]@($db.schedules)
                [void]$schedList.Add([ordered]@{
                    id = "sch_" + [guid]::NewGuid().ToString("N").Substring(0, 8)
                    studentId = $newId
                    type = "study"
                    subject = "Kesirler"
                    title = (T "Kesirler \u00C7al\u0131\u015Fma Oturumu (3 Ana Soru)")
                    dayLabel = (T "Bug\u00FCn")
                    timeRange = "18:00 - 18:30"
                    status = (T "Ba\u015Flamaya Haz\u0131r")
                })
                $db.schedules = @($schedList)

                New-SessionForUser -Db $db -Response $res -UserId $newId
                Send-Json -Context $ctx -StatusCode 201 -Payload @{ ok = $true; redirectTo = "/ogrenci" }
                continue
            }

            # Parent Auth
            if ($method -eq "POST" -and $path -eq "/api/auth/parent/demo") {
                $demoParent = @($db.users) | Where-Object { $_.id -eq "par_ayse" -and $_.role -eq "parent" } | Select-Object -First 1
                if (-not $demoParent) {
                    Send-Json -Context $ctx -StatusCode 404 -Payload @{ ok = $false; error = (T "Demo veli hesab\u0131 bulunamad\u0131.") }
                    continue
                }
                New-SessionForUser -Db $db -Response $res -UserId $demoParent.id
                $redir = if (Has-KvkkAck -Db $db -UserId $demoParent.id) { "/veli" } else { "/kvkk-onay" }
                Send-Json -Context $ctx -StatusCode 200 -Payload @{ ok = $true; redirectTo = $redir }
                continue
            }

            if ($method -eq "POST" -and $path -eq "/api/auth/parent/login") {
                $body = Read-JsonBody -Request $req
                $email = ([string]$body.email).Trim().ToLowerInvariant()
                $pw = [string]$body.password
                $matched = @($db.users) | Where-Object {
                    $_.role -eq "parent" -and $_.email.ToLowerInvariant() -eq $email
                } | Select-Object -First 1

                if (-not $matched -or -not (Test-Password -PlainPassword $pw -Salt $matched.passwordSalt -ExpectedHash $matched.passwordHash)) {
                    Send-Json -Context $ctx -StatusCode 401 -Payload @{ ok = $false; error = (T "E-posta veya parola hatal\u0131.") }
                    continue
                }
                New-SessionForUser -Db $db -Response $res -UserId $matched.id
                $redir = if (Has-KvkkAck -Db $db -UserId $matched.id) { "/veli" } else { "/kvkk-onay" }
                Send-Json -Context $ctx -StatusCode 200 -Payload @{ ok = $true; redirectTo = $redir }
                continue
            }

            if ($method -eq "POST" -and $path -eq "/api/auth/parent/register") {
                $body = Read-JsonBody -Request $req
                $firstName = ([string]$body.firstName).Trim()
                $lastName = ([string]$body.lastName).Trim()
                $email = ([string]$body.email).Trim().ToLowerInvariant()
                $pwPlain = [string]$body.password
                $pairingCode = ([string]$body.pairingCode).Trim().ToUpperInvariant()

                if (-not $body.kvkkAccepted) {
                    Send-Json -Context $ctx -StatusCode 400 -Payload @{ ok = $false; error = (T "KVKK Ayd\u0131nlatma Metni onay\u0131 zorunludur.") }
                    continue
                }
                if ([string]::IsNullOrWhiteSpace($firstName) -or [string]::IsNullOrWhiteSpace($lastName) -or [string]::IsNullOrWhiteSpace($email) -or $pwPlain.Length -lt 4) {
                    Send-Json -Context $ctx -StatusCode 400 -Payload @{ ok = $false; error = (T "T\u00FCm zorunlu alanlar\u0131 doldurun (parola en az 4 karakter).") }
                    continue
                }

                $dup = @($db.users) | Where-Object { $_.role -eq "parent" -and $_.email.ToLowerInvariant() -eq $email } | Select-Object -First 1
                if ($dup) {
                    Send-Json -Context $ctx -StatusCode 409 -Payload @{ ok = $false; error = (T "Bu e-posta ile kay\u0131tl\u0131 bir veli hesab\u0131 zaten var.") }
                    continue
                }

                $matchedCode = $null
                if (-not [string]::IsNullOrWhiteSpace($pairingCode)) {
                    $matchedCode = @($db.pairingCodes) | Where-Object { $_.code.ToUpperInvariant() -eq $pairingCode } | Select-Object -First 1
                    if (-not $matchedCode -or $matchedCode.used) {
                        Send-Json -Context $ctx -StatusCode 400 -Payload @{ ok = $false; error = (T "E\u015Fle\u015Ftirme kodu ge\u00E7ersiz veya daha \u00F6nce kullan\u0131lm\u0131\u015F.") }
                        continue
                    }
                }

                $nowIso = (Get-Date).ToString("o")
                $presentedAt = if ([string]::IsNullOrWhiteSpace([string]$body.kvkkPresentedAt)) { $nowIso } else { [string]$body.kvkkPresentedAt }
                $pwRec = New-PasswordRecord -PlainPassword $pwPlain
                $newId = "par_" + [guid]::NewGuid().ToString("N").Substring(0, 10)

                $usersList = [System.Collections.ArrayList]@($db.users)
                [void]$usersList.Add([ordered]@{
                    id = $newId
                    role = "parent"
                    firstName = $firstName
                    lastName = $lastName
                    email = $email
                    passwordSalt = $pwRec.salt
                    passwordHash = $pwRec.hash
                    isDemo = $false
                    createdAt = $nowIso
                })
                $db.users = @($usersList)

                $ackList = [System.Collections.ArrayList]@($db.kvkkAcknowledgements)
                [void]$ackList.Add([ordered]@{
                    id = "ack_" + [guid]::NewGuid().ToString("N").Substring(0, 10)
                    userId = $newId
                    role = "parent"
                    noticeVersion = $db.kvkkNotices.parent.version
                    presentedAt = $presentedAt
                    acknowledged = $true
                    acknowledgedAt = $nowIso
                })
                $db.kvkkAcknowledgements = @($ackList)

                $consentList = [System.Collections.ArrayList]@($db.consentPreferences)
                [void]$consentList.Add([ordered]@{
                    userId = $newId
                    aiFeedbackConsent = [bool]$body.aiFeedbackConsent
                    learningAnalyticsConsent = [bool]$body.learningAnalyticsConsent
                    updatedAt = $nowIso
                })
                $db.consentPreferences = @($consentList)

                if ($matchedCode) {
                    $matchedCode.used = $true
                    $matchedCode.usedByParentId = $newId
                    $matchedCode.usedAt = $nowIso
                    $linksList = [System.Collections.ArrayList]@($db.parentLinks)
                    [void]$linksList.Add([ordered]@{
                        id = "link_" + [guid]::NewGuid().ToString("N").Substring(0, 8)
                        parentId = $newId
                        studentId = $matchedCode.studentId
                        pairingCode = $matchedCode.code
                        teacherName = $matchedCode.teacherName
                        linkedAt = $nowIso
                    })
                    $db.parentLinks = @($linksList)
                }

                New-SessionForUser -Db $db -Response $res -UserId $newId
                Send-Json -Context $ctx -StatusCode 201 -Payload @{ ok = $true; redirectTo = "/veli" }
                continue
            }

            if ($method -eq "POST" -and $path -eq "/api/auth/logout") {
                $sid = Get-SessionIdFromRequest -Request $req
                if (-not [string]::IsNullOrWhiteSpace($sid)) {
                    $db.sessions = @($db.sessions | Where-Object { $_.id -ne $sid })
                    Save-Database -Db $db
                }
                Clear-SessionCookie -Response $res
                Send-Json -Context $ctx -StatusCode 200 -Payload @{ ok = $true }
                continue
            }

            # Authenticated endpoints below
            if ($method -eq "GET" -and $path -eq "/api/me") {
                $user = Get-AuthUser -Db $db -Request $req
                if (-not $user) { Send-Json -Context $ctx -StatusCode 401 -Payload @{ ok = $false; error = "Oturum gerekli." }; continue }
                $acks = @($db.kvkkAcknowledgements | Where-Object { $_.userId -eq $user.id })
                $pref = Get-UserConsent -Db $db -UserId $user.id
                Send-Json -Context $ctx -StatusCode 200 -Payload @{
                    ok = $true
                    user = (Get-SanitizedUser -User $user)
                    kvkkAcknowledgements = $acks
                    consentPreferences = $pref
                }
                continue
            }

            if ($method -eq "POST" -and $path -eq "/api/kvkk/acknowledge") {
                $user = Get-AuthUser -Db $db -Request $req
                if (-not $user) { Send-Json -Context $ctx -StatusCode 401 -Payload @{ ok = $false; error = "Oturum gerekli." }; continue }
                $body = Read-JsonBody -Request $req
                $nowIso = (Get-Date).ToString("o")
                $presentedAt = if ($body -and -not [string]::IsNullOrWhiteSpace([string]$body.presentedAt)) { [string]$body.presentedAt } else { $nowIso }
                $noticeVer = if ($user.role -eq "parent") { $db.kvkkNotices.parent.version } else { $db.kvkkNotices.student.version }
                $ackList = [System.Collections.ArrayList]@($db.kvkkAcknowledgements)
                [void]$ackList.Add([ordered]@{
                    id = "ack_" + [guid]::NewGuid().ToString("N").Substring(0, 10)
                    userId = $user.id
                    role = $user.role
                    noticeVersion = $noticeVer
                    presentedAt = $presentedAt
                    acknowledged = $true
                    acknowledgedAt = $nowIso
                })
                $db.kvkkAcknowledgements = @($ackList)
                Save-Database -Db $db
                $redir = Get-PanelPath -User $user
                Send-Json -Context $ctx -StatusCode 200 -Payload @{ ok = $true; redirectTo = $redir }
                continue
            }

            if ($method -eq "PUT" -and $path -eq "/api/preferences") {
                $user = Get-AuthUser -Db $db -Request $req
                if (-not $user) { Send-Json -Context $ctx -StatusCode 401 -Payload @{ ok = $false; error = "Oturum gerekli." }; continue }
                $body = Read-JsonBody -Request $req
                $nowIso = (Get-Date).ToString("o")
                $existing = @($db.consentPreferences) | Where-Object { $_.userId -eq $user.id } | Select-Object -First 1
                if ($existing) {
                    $existing.aiFeedbackConsent = [bool]$body.aiFeedbackConsent
                    $existing.learningAnalyticsConsent = [bool]$body.learningAnalyticsConsent
                    $existing.updatedAt = $nowIso
                } else {
                    $list = [System.Collections.ArrayList]@($db.consentPreferences)
                    [void]$list.Add([ordered]@{
                        userId = $user.id
                        aiFeedbackConsent = [bool]$body.aiFeedbackConsent
                        learningAnalyticsConsent = [bool]$body.learningAnalyticsConsent
                        updatedAt = $nowIso
                    })
                    $db.consentPreferences = @($list)
                }
                Save-Database -Db $db
                Send-Json -Context $ctx -StatusCode 200 -Payload @{ ok = $true; consentPreferences = (Get-UserConsent -Db $db -UserId $user.id) }
                continue
            }

            # Student-only APIs
            if ($method -eq "GET" -and $path -eq "/api/student/dashboard") {
                $user = Get-AuthUser -Db $db -Request $req
                if (-not $user) { Send-Json -Context $ctx -StatusCode 401 -Payload @{ ok = $false; error = "Oturum gerekli." }; continue }
                if ($user.role -ne "student") { Send-Json -Context $ctx -StatusCode 403 -Payload @{ ok = $false; error = (T "Yetkisiz eri\u015Fim.") }; continue }
                if (-not (Has-KvkkAck -Db $db -UserId $user.id)) { Send-Json -Context $ctx -StatusCode 403 -Payload @{ ok = $false; error = "KVKK onayi gerekli." }; continue }

                $mySchedules = @($db.schedules | Where-Object { $_.studentId -eq $user.id })
                $myResults = @($db.quizResults | Where-Object { $_.studentId -eq $user.id })
                $pref = Get-UserConsent -Db $db -UserId $user.id
                Send-Json -Context $ctx -StatusCode 200 -Payload @{
                    ok = $true
                    user = (Get-SanitizedUser -User $user)
                    schedules = $mySchedules
                    quizResults = $myResults
                    consentPreferences = $pref
                }
                continue
            }

            if ($method -eq "POST" -and $path -eq "/api/student/quiz-result") {
                $user = Get-AuthUser -Db $db -Request $req
                if (-not $user) { Send-Json -Context $ctx -StatusCode 401 -Payload @{ ok = $false; error = "Oturum gerekli." }; continue }
                if ($user.role -ne "student") { Send-Json -Context $ctx -StatusCode 403 -Payload @{ ok = $false; error = (T "Yetkisiz eri\u015Fim.") }; continue }
                $body = Read-JsonBody -Request $req
                $resList = [System.Collections.ArrayList]@($db.quizResults)
                [void]$resList.Add([ordered]@{
                    id = "qr_" + [guid]::NewGuid().ToString("N").Substring(0, 8)
                    studentId = $user.id
                    topic = [string]$body.topic
                    firstTryCorrect = [int]$body.firstTryCorrect
                    total = [int]$body.total
                    completedAt = (Get-Date).ToString("o")
                })
                $db.quizResults = @($resList)

                # Testte yanlis yapilan sorular "Yanlislarim" listesine eklenir (tekrar sorusu cozuldugu icin ogrenilmis sayilir)
                if ($body.mistakes) {
                    $misList = [System.Collections.ArrayList]@($db.mistakes)
                    $nowIso = (Get-Date).ToString("o")
                    foreach ($m in @($body.mistakes)) {
                        if (-not $m -or [string]::IsNullOrWhiteSpace([string]$m.question)) { continue }
                        [void]$misList.Add([ordered]@{
                            id = "mis_" + [guid]::NewGuid().ToString("N").Substring(0, 8)
                            studentId = $user.id
                            subject = "Matematik"
                            topic = "Kesirler"
                            source = [string]$body.topic
                            date = $nowIso
                            question = [string]$m.question
                            options = @($m.options | ForEach-Object { [string]$_ })
                            studentAnswer = [string]$m.studentAnswer
                            correctAnswer = [string]$m.correctAnswer
                            misconception = [string]$m.misconception
                            misconceptionLabel = (Limit-Text -Text ([string]$m.misconceptionLabel) -Max 80)
                            explanation = [string]$m.explanation
                            similar = [ordered]@{
                                question = [string]$m.similar.question
                                options = @($m.similar.options | ForEach-Object { [string]$_ })
                                correctAnswer = [string]$m.similar.correctAnswer
                                hint = [string]$m.similar.hint
                            }
                            status = "learned"
                            attempts = 1
                            learnedAt = $nowIso
                        })
                    }
                    $db.mistakes = @($misList)
                    # Testte cozulen tekrar sorulari da haftalik tekrar sayisina girer
                    $logList = [System.Collections.ArrayList]@($db.reviewLog | Where-Object { $_ })
                    foreach ($m in @($body.mistakes)) {
                        if (-not $m) { continue }
                        [void]$logList.Add([ordered]@{ id = "rv_" + [guid]::NewGuid().ToString("N").Substring(0, 8); studentId = $user.id; mistakeId = $null; mode = "quiz"; date = $nowIso; correct = $true })
                    }
                    $db.reviewLog = @($logList)
                }
                Save-Database -Db $db
                Send-Json -Context $ctx -StatusCode 201 -Payload @{ ok = $true }
                continue
            }

            # Parent-only APIs
            if ($method -eq "GET" -and $path -eq "/api/parent/dashboard") {
                $user = Get-AuthUser -Db $db -Request $req
                if (-not $user) { Send-Json -Context $ctx -StatusCode 401 -Payload @{ ok = $false; error = "Oturum gerekli." }; continue }
                if ($user.role -ne "parent") { Send-Json -Context $ctx -StatusCode 403 -Payload @{ ok = $false; error = (T "Yetkisiz eri\u015Fim.") }; continue }
                if (-not (Has-KvkkAck -Db $db -UserId $user.id)) { Send-Json -Context $ctx -StatusCode 403 -Payload @{ ok = $false; error = "KVKK onayi gerekli." }; continue }

                $links = @($db.parentLinks | Where-Object { $_.parentId -eq $user.id })
                foreach ($lnk in $links) { Update-LateNotifications -Db $db -StudentId $lnk.studentId }
                $linkedStudents = @()
                foreach ($lnk in $links) {
                    $st = @($db.users) | Where-Object { $_.id -eq $lnk.studentId -and $_.role -eq "student" } | Select-Object -First 1
                    if ($st) {
                        $linkedStudents += [ordered]@{
                            link = $lnk
                            student = (Get-SanitizedUser -User $st)
                            schedules = @($db.schedules | Where-Object { $_.studentId -eq $st.id })
                            notifications = @($db.notifications | Where-Object { $_.studentId -eq $st.id })
                            quizResults = @($db.quizResults | Where-Object { $_.studentId -eq $st.id })
                        }
                    }
                }
                Send-Json -Context $ctx -StatusCode 200 -Payload @{
                    ok = $true
                    user = (Get-SanitizedUser -User $user)
                    linkedStudents = $linkedStudents
                }
                continue
            }

            if ($method -eq "GET" -and $path -eq "/api/parent/student") {
                $user = Get-AuthUser -Db $db -Request $req
                if (-not $user) { Send-Json -Context $ctx -StatusCode 401 -Payload @{ ok = $false; error = "Oturum gerekli." }; continue }
                if ($user.role -ne "parent") { Send-Json -Context $ctx -StatusCode 403 -Payload @{ ok = $false; error = (T "Yetkisiz eri\u015Fim.") }; continue }

                $targetStudentId = $req.QueryString["studentId"]
                $hasLink = @($db.parentLinks | Where-Object { $_.parentId -eq $user.id -and $_.studentId -eq $targetStudentId }).Count -gt 0
                if (-not $hasLink) {
                    Send-Json -Context $ctx -StatusCode 403 -Payload @{ ok = $false; error = (T "Bu \u00F6\u011Frencinin bilgilerine eri\u015Fim yetkiniz yok.") }
                    continue
                }
                $st = @($db.users) | Where-Object { $_.id -eq $targetStudentId -and $_.role -eq "student" } | Select-Object -First 1
                Send-Json -Context $ctx -StatusCode 200 -Payload @{ ok = $true; student = (Get-SanitizedUser -User $st) }
                continue
            }

            if ($method -eq "POST" -and $path -eq "/api/parent/link") {
                $user = Get-AuthUser -Db $db -Request $req
                if (-not $user) { Send-Json -Context $ctx -StatusCode 401 -Payload @{ ok = $false; error = "Oturum gerekli." }; continue }
                if ($user.role -ne "parent") { Send-Json -Context $ctx -StatusCode 403 -Payload @{ ok = $false; error = (T "Yetkisiz eri\u015Fim.") }; continue }
                $body = Read-JsonBody -Request $req
                $code = ([string]$body.pairingCode).Trim().ToUpperInvariant()

                $matchedCode = @($db.pairingCodes) | Where-Object { $_.code.ToUpperInvariant() -eq $code } | Select-Object -First 1
                if (-not $matchedCode) {
                    Send-Json -Context $ctx -StatusCode 400 -Payload @{ ok = $false; error = (T "Ge\u00E7ersiz \u00F6\u011Fretmen e\u015Fle\u015Ftirme kodu.") }
                    continue
                }
                if ($matchedCode.used) {
                    Send-Json -Context $ctx -StatusCode 400 -Payload @{ ok = $false; error = (T "Bu tek kullan\u0131ml\u0131k e\u015Fle\u015Ftirme kodu daha \u00F6nce kullan\u0131lm\u0131\u015F.") }
                    continue
                }

                $alreadyLinked = @($db.parentLinks | Where-Object { $_.parentId -eq $user.id -and $_.studentId -eq $matchedCode.studentId }).Count -gt 0
                if ($alreadyLinked) {
                    Send-Json -Context $ctx -StatusCode 409 -Payload @{ ok = $false; error = (T "Bu \u00F6\u011Frenci hesab\u0131na zaten ba\u011Fl\u0131s\u0131n\u0131z.") }
                    continue
                }

                $nowIso = (Get-Date).ToString("o")
                $matchedCode.used = $true
                $matchedCode.usedByParentId = $user.id
                $matchedCode.usedAt = $nowIso

                $linksList = [System.Collections.ArrayList]@($db.parentLinks)
                [void]$linksList.Add([ordered]@{
                    id = "link_" + [guid]::NewGuid().ToString("N").Substring(0, 8)
                    parentId = $user.id
                    studentId = $matchedCode.studentId
                    pairingCode = $matchedCode.code
                    teacherName = $matchedCode.teacherName
                    linkedAt = $nowIso
                })
                $db.parentLinks = @($linksList)
                Save-Database -Db $db
                Send-Json -Context $ctx -StatusCode 200 -Payload @{ ok = $true }
                continue
            }

            # ---------- Ogrenci: hedefler, hedef fotografi, hedef okul ----------
            if ($method -eq "GET" -and $path -eq "/api/student/goals") {
                $user = Require-Role -Db $db -Context $ctx -Role "student"
                if (-not $user) { continue }
                $ts = @($db.targetSchools) | Where-Object { $_.studentId -eq $user.id } | Select-Object -First 1
                $seedCatalog = $null; $programCatalog = $null
                try { $seedObj = [System.IO.File]::ReadAllText($seedPath, [System.Text.Encoding]::UTF8) | ConvertFrom-Json; $seedCatalog = $seedObj.schoolCatalog; $programCatalog = $seedObj.programCatalog } catch {}
                $tp = @($db.targetPrograms) | Where-Object { $_.studentId -eq $user.id } | Select-Object -First 1
                # 9-12. sinif: lise (YKS hedefi); digerleri ortaokul (LGS hedefi)
                $gradeNum = 0; [void][int]::TryParse(([regex]::Match([string]$user.gradeLevel, '\d+').Value), [ref]$gradeNum)
                $level = if ($gradeNum -ge 9) { "lise" } else { "ortaokul" }
                Send-Json -Context $ctx -StatusCode 200 -Payload @{
                    ok = $true
                    level = $level
                    goals = @($db.goals | Where-Object { $_.studentId -eq $user.id })
                    targetSchool = $ts
                    schoolCatalog = @($seedCatalog)
                    targetProgram = $tp
                    programCatalog = @($programCatalog)
                    exams = @($db.exams | Where-Object { $_.studentId -eq $user.id })
                }
                continue
            }

            if ($method -eq "POST" -and $path -eq "/api/student/goals") {
                $user = Require-Role -Db $db -Context $ctx -Role "student"
                if (-not $user) { continue }
                $body = Read-JsonBody -Request $req
                $title = Limit-Text -Text ([string]$body.title) -Max 120
                if (-not $title) { Send-Json -Context $ctx -StatusCode 400 -Payload @{ ok = $false; error = (T "Hedefin i\u00E7in k\u0131sa bir ba\u015Fl\u0131k yaz.") }; continue }
                if (@($db.goals | Where-Object { $_.studentId -eq $user.id }).Count -ge 20) { Send-Json -Context $ctx -StatusCode 400 -Payload @{ ok = $false; error = (T "En fazla 20 hedef ekleyebilirsin.") }; continue }
                $gid = "goal_" + [guid]::NewGuid().ToString("N").Substring(0, 10)
                $hasPhoto = $false
                $photo = [string]$body.photo
                if ($photo) {
                    # Yalnizca kucultulmus JPEG/PNG kabul edilir; dosya kullanicinin verisi oldugu icin veri klasorunde, git disinda tutulur
                    $m = [regex]::Match($photo, '^data:image/(jpeg|png);base64,([A-Za-z0-9+/=]+)$')
                    if (-not $m.Success) { Send-Json -Context $ctx -StatusCode 400 -Payload @{ ok = $false; error = (T "Foto\u011Fraf okunamad\u0131. JPG ya da PNG se\u00E7.") }; continue }
                    $bytes = $null
                    try { $bytes = [Convert]::FromBase64String($m.Groups[2].Value) } catch {}
                    $isJpeg = $bytes -and $bytes.Length -gt 3 -and $bytes[0] -eq 0xFF -and $bytes[1] -eq 0xD8
                    $isPng = $bytes -and $bytes.Length -gt 8 -and $bytes[0] -eq 0x89 -and $bytes[1] -eq 0x50 -and $bytes[2] -eq 0x4E -and $bytes[3] -eq 0x47
                    if (-not ($isJpeg -or $isPng) -or $bytes.Length -gt 900KB) { Send-Json -Context $ctx -StatusCode 400 -Payload @{ ok = $false; error = (T "Foto\u011Fraf \u00E7ok b\u00FCy\u00FCk ya da ge\u00E7ersiz.") }; continue }
                    $ext = if ($isJpeg) { "jpg" } else { "png" }
                    [System.IO.File]::WriteAllBytes((Join-Path $uploadsDir "$gid.$ext"), $bytes)
                    $hasPhoto = $ext
                }
                $goal = [ordered]@{
                    id = $gid
                    studentId = $user.id
                    title = $title
                    note = (Limit-Text -Text ([string]$body.note) -Max 300)
                    targetDate = (Limit-Text -Text ([string]$body.targetDate) -Max 10)
                    photo = $hasPhoto
                    done = $false
                    createdAt = (Get-Date).ToString("o")
                }
                $db.goals = @(@($db.goals | Where-Object { $_ }) + $goal)
                Save-Database -Db $db
                Send-Json -Context $ctx -StatusCode 201 -Payload @{ ok = $true; goal = $goal }
                continue
            }

            if ($method -eq "POST" -and ($path -eq "/api/student/goals/done" -or $path -eq "/api/student/goals/delete")) {
                $user = Require-Role -Db $db -Context $ctx -Role "student"
                if (-not $user) { continue }
                $body = Read-JsonBody -Request $req
                $g = @($db.goals) | Where-Object { $_.id -eq [string]$body.id -and $_.studentId -eq $user.id } | Select-Object -First 1
                if (-not $g) { Send-Json -Context $ctx -StatusCode 404 -Payload @{ ok = $false; error = "Hedef bulunamadi." }; continue }
                if ($path -like "*/done") {
                    $g.done = [bool]$body.done
                } else {
                    if ($g.photo) { foreach ($ext in "jpg", "png") { $f = Join-Path $uploadsDir ($g.id + "." + $ext); if (Test-Path $f) { Remove-Item $f -Force } } }
                    $db.goals = @($db.goals | Where-Object { $_.id -ne $g.id })
                }
                Save-Database -Db $db
                Send-Json -Context $ctx -StatusCode 200 -Payload @{ ok = $true }
                continue
            }

            if ($method -eq "GET" -and $path -eq "/api/student/goal-photo") {
                $user = Require-Role -Db $db -Context $ctx -Role "student"
                if (-not $user) { continue }
                $g = @($db.goals) | Where-Object { $_.id -eq [string]$req.QueryString["id"] -and $_.studentId -eq $user.id } | Select-Object -First 1
                $file = $null
                if ($g -and $g.photo) { $file = Join-Path $uploadsDir ($g.id + "." + [string]$g.photo) }
                if (-not $file -or -not (Test-Path $file)) { $res.StatusCode = 404; $res.Close(); continue }
                $ctx.Response.Headers.Add("Cache-Control", "private, max-age=86400")
                Send-File -Context $ctx -StatusCode 200 -FilePath $file -ContentType $(if ($g.photo -eq "png") { "image/png" } else { "image/jpeg" })
                continue
            }

            if ($method -eq "PUT" -and $path -eq "/api/student/target-school") {
                $user = Require-Role -Db $db -Context $ctx -Role "student"
                if (-not $user) { continue }
                $body = Read-JsonBody -Request $req
                $name = Limit-Text -Text ([string]$body.schoolName) -Max 120
                $past = @()
                foreach ($p in @($body.pastNets)) {
                    if (-not $p) { continue }
                    $y = [int]$p.year; $n = [double]$p.net
                    if ($y -ge 2015 -and $y -le 2100 -and $n -gt 0 -and $n -le 90) { $past += [ordered]@{ year = $y; net = [Math]::Round($n, 2) } }
                }
                if (-not $name -or $past.Count -eq 0) {
                    Send-Json -Context $ctx -StatusCode 400 -Payload @{ ok = $false; error = (T "Okul ad\u0131n\u0131 ve en az bir y\u0131l\u0131n netini (0-90) gir.") }
                    continue
                }
                $rec = [ordered]@{ studentId = $user.id; schoolName = $name; isExample = [bool]$body.isExample; pastNets = @($past | Sort-Object { $_.year }); updatedAt = (Get-Date).ToString("o") }
                $db.targetSchools = @(@($db.targetSchools | Where-Object { $_ -and $_.studentId -ne $user.id }) + $rec)
                Save-Database -Db $db
                Send-Json -Context $ctx -StatusCode 200 -Payload @{ ok = $true; targetSchool = $rec }
                continue
            }

            # Lise: hedef bolum, tercih edilen universite ve ogrencinin kendi ekledigi bolumler (gercek degerler icin)
            if ($method -eq "PUT" -and $path -eq "/api/student/target-program") {
                $user = Require-Role -Db $db -Context $ctx -Role "student"
                if (-not $user) { continue }
                $body = Read-JsonBody -Request $req
                $dept = Limit-Text -Text ([string]$body.department) -Max 120
                if (-not $dept) { Send-Json -Context $ctx -StatusCode 400 -Payload @{ ok = $false; error = (T "Hedef b\u00F6l\u00FCm\u00FCn\u00FC se\u00E7.") }; continue }
                $custom = @()
                foreach ($cp in @($body.customPrograms)) {
                    if (-not $cp) { continue }
                    $u = Limit-Text -Text ([string]$cp.university) -Max 120
                    $d = Limit-Text -Text ([string]$cp.department) -Max 120
                    $tn = [double]$cp.tytNet; $an = [double]$cp.aytNet; $yr = [int]$cp.year
                    $st = ([string]$cp.scoreType).ToUpperInvariant()
                    if (-not $u -or -not $d -or $tn -le 0 -or $tn -gt 120 -or $an -lt 0 -or $an -gt 80) { continue }
                    if (@("SAY", "EA", "SOZ", "DIL") -notcontains $st) { $st = "SAY" }
                    if ($yr -lt 2015 -or $yr -gt 2100) { $yr = (Get-Date).Year - 1 }
                    $custom += [ordered]@{ id = "cp_" + [guid]::NewGuid().ToString("N").Substring(0, 8); university = $u; department = $d; scoreType = $st; year = $yr; tytNet = [Math]::Round($tn, 2); aytNet = [Math]::Round($an, 2); isExample = $false }
                    if ($custom.Count -ge 20) { break }
                }
                $rec = [ordered]@{
                    studentId = $user.id
                    department = $dept
                    preferredUniversity = (Limit-Text -Text ([string]$body.preferredUniversity) -Max 120)
                    customPrograms = @($custom)
                    updatedAt = (Get-Date).ToString("o")
                }
                $db.targetPrograms = @(@($db.targetPrograms | Where-Object { $_ -and $_.studentId -ne $user.id }) + $rec)
                Save-Database -Db $db
                Send-Json -Context $ctx -StatusCode 200 -Payload @{ ok = $true; targetProgram = $rec }
                continue
            }

            # ---------- Ogretmen: giris, sinif paneli, veli eslestirme kodu ----------
            if ($method -eq "POST" -and $path -eq "/api/auth/teacher/demo") {
                $tu = @($db.users) | Where-Object { $_.id -eq "tch_ahmet" -and $_.role -eq "teacher" } | Select-Object -First 1
                if (-not $tu) { Send-Json -Context $ctx -StatusCode 404 -Payload @{ ok = $false; error = "Demo ogretmen hesabi bulunamadi." }; continue }
                New-SessionForUser -Db $db -Response $res -UserId $tu.id
                $redir = if (Has-KvkkAck -Db $db -UserId $tu.id) { "/ogretmen" } else { "/kvkk-onay" }
                Send-Json -Context $ctx -StatusCode 200 -Payload @{ ok = $true; redirectTo = $redir }
                continue
            }

            if ($method -eq "POST" -and $path -eq "/api/auth/teacher/login") {
                $body = Read-JsonBody -Request $req
                $email = ([string]$body.email).Trim().ToLowerInvariant()
                $tu = @($db.users) | Where-Object { $_.role -eq "teacher" -and ([string]$_.email).ToLowerInvariant() -eq $email } | Select-Object -First 1
                if (-not $tu -or -not (Test-Password -PlainPassword ([string]$body.password) -Salt $tu.passwordSalt -ExpectedHash $tu.passwordHash)) {
                    Send-Json -Context $ctx -StatusCode 401 -Payload @{ ok = $false; error = (T "E-posta veya parola hatal\u0131.") }
                    continue
                }
                New-SessionForUser -Db $db -Response $res -UserId $tu.id
                $redir = if (Has-KvkkAck -Db $db -UserId $tu.id) { "/ogretmen" } else { "/kvkk-onay" }
                Send-Json -Context $ctx -StatusCode 200 -Payload @{ ok = $true; redirectTo = $redir }
                continue
            }

            # Ogretmen yalnizca kendi sinifindaki ogrencilerin ogrenme verilerini gorur (parola, e-posta, riza gecmisi gonderilmez)
            if ($method -eq "GET" -and $path -eq "/api/teacher/dashboard") {
                $user = Require-Role -Db $db -Context $ctx -Role "teacher"
                if (-not $user) { continue }
                $ids = Get-TeacherStudentIds -Db $db -TeacherId $user.id
                $students = @()
                foreach ($sid in $ids) {
                    $st = @($db.users) | Where-Object { $_.id -eq $sid -and $_.role -eq "student" } | Select-Object -First 1
                    if (-not $st) { continue }
                    $students += [ordered]@{
                        student = (Get-SanitizedUser -User $st)
                        parentLinked = (@($db.parentLinks | Where-Object { $_.studentId -eq $sid }).Count -gt 0)
                        exams = @($db.exams | Where-Object { $_.studentId -eq $sid })
                        mistakes = @($db.mistakes | Where-Object { $_.studentId -eq $sid })
                        focusSessions = @($db.focusSessions | Where-Object { $_.studentId -eq $sid })
                        quizResults = @($db.quizResults | Where-Object { $_.studentId -eq $sid })
                    }
                }
                $codes = @($db.pairingCodes | Where-Object { $_.teacherId -eq $user.id -and ($ids -contains [string]$_.studentId) } | ForEach-Object {
                    [ordered]@{ code = $_.code; studentId = $_.studentId; used = [bool]$_.used; usedAt = $_.usedAt; createdAt = $_.createdAt }
                })
                $alerts = @($db.teacherAlerts | Where-Object { $_ -and $_.teacherId -eq $user.id -and ($ids -contains [string]$_.studentId) } | Sort-Object -Property createdAt -Descending | Select-Object -First 30)
                Send-Json -Context $ctx -StatusCode 200 -Payload @{
                    ok = $true; teacher = (Get-SanitizedUser -User $user); students = @($students); codes = @($codes)
                    alerts = @($alerts)
                    leaderboard = @(Get-BadgeLeaderboard -Db $db -StudentIds $ids)
                }
                continue
            }

            if ($method -eq "POST" -and $path -eq "/api/teacher/alerts/read") {
                $user = Require-Role -Db $db -Context $ctx -Role "teacher"
                if (-not $user) { continue }
                foreach ($a in @($db.teacherAlerts | Where-Object { $_ -and $_.teacherId -eq $user.id })) { $a.read = $true }
                Save-Database -Db $db
                Send-Json -Context $ctx -StatusCode 200 -Payload @{ ok = $true }
                continue
            }

            if ($method -eq "POST" -and $path -eq "/api/teacher/pairing-code") {
                $user = Require-Role -Db $db -Context $ctx -Role "teacher"
                if (-not $user) { continue }
                $body = Read-JsonBody -Request $req
                $sid = [string]$body.studentId
                if (-not ((Get-TeacherStudentIds -Db $db -TeacherId $user.id) -contains $sid)) {
                    Send-Json -Context $ctx -StatusCode 403 -Payload @{ ok = $false; error = (T "Bu \u00F6\u011Frenci s\u0131n\u0131f\u0131n\u0131zda de\u011Fil.") }
                    continue
                }
                # Ayni ogrenci icin kullanilmamis kod varsa yenisini uretmek yerine onu dondur
                $open = @($db.pairingCodes | Where-Object { $_.studentId -eq $sid -and $_.teacherId -eq $user.id -and -not $_.used }) | Select-Object -Last 1
                if ($open -and -not $body.forceNew) {
                    Send-Json -Context $ctx -StatusCode 200 -Payload @{ ok = $true; code = $open.code; reused = $true }
                    continue
                }
                $code = New-PairingCodeValue -Db $db
                $list = [System.Collections.ArrayList]@($db.pairingCodes)
                [void]$list.Add([ordered]@{
                    code = $code
                    studentId = $sid
                    teacherId = $user.id
                    teacherName = ($user.firstName + " " + $user.lastName)
                    used = $false
                    usedByParentId = $null
                    usedAt = $null
                    createdAt = (Get-Date).ToString("o")
                })
                $db.pairingCodes = @($list)
                Save-Database -Db $db
                Send-Json -Context $ctx -StatusCode 201 -Payload @{ ok = $true; code = $code; reused = $false }
                continue
            }

            # ---------- Hatirlaticilar (uygulama acikken istemci dakikada bir sorar) ----------
            if ($method -eq "GET" -and $path -eq "/api/reminders") {
                $user = Get-AuthUser -Db $db -Request $req
                if (-not $user) { Send-Json -Context $ctx -StatusCode 401 -Payload @{ ok = $false; error = "Oturum gerekli." }; continue }
                if (-not (Has-KvkkAck -Db $db -UserId $user.id)) { Send-Json -Context $ctx -StatusCode 403 -Payload @{ ok = $false; error = "KVKK onayi gerekli." }; continue }
                $items = @()
                if ($user.role -eq "student") {
                    $items = @(Get-StudyReminders -Db $db -StudentId $user.id)
                } elseif ($user.role -eq "teacher") {
                    $tIds = Get-TeacherStudentIds -Db $db -TeacherId $user.id
                    $items = @($db.teacherAlerts | Where-Object { $_ -and $_.teacherId -eq $user.id -and -not $_.read -and ($tIds -contains [string]$_.studentId) } | ForEach-Object {
                        [ordered]@{ id = $_.id; type = "focus_exit"; studentName = $_.studentName; subject = $_.subject; leftCount = $_.leftCount; createdAt = $_.createdAt; state = "alert" }
                    })
                } else {
                    foreach ($lnk in @($db.parentLinks | Where-Object { $_.parentId -eq $user.id })) {
                        Update-LateNotifications -Db $db -StudentId $lnk.studentId
                        $items += @(Get-StudyReminders -Db $db -StudentId $lnk.studentId)
                    }
                }
                Send-Json -Context $ctx -StatusCode 200 -Payload @{ ok = $true; role = $user.role; now = (Get-LocalNow).ToString("HH:mm"); items = @($items) }
                continue
            }

            if ($method -eq "POST" -and $path -eq "/api/student/study-start") {
                $user = Require-Role -Db $db -Context $ctx -Role "student"
                if (-not $user) { continue }
                $body = Read-JsonBody -Request $req
                $list = [System.Collections.ArrayList]@($db.studyStarts)
                [void]$list.Add([ordered]@{
                    id = "ss_" + [guid]::NewGuid().ToString("N").Substring(0, 8)
                    studentId = $user.id
                    activity = $(if ($body -and $body.activity) { (Limit-Text -Text ([string]$body.activity) -Max 20) } else { "study" })
                    date = (Get-LocalNow).ToString("o")
                })
                # Liste buyumesin: ogrenci basina son 200 kayit
                $mine = @($list | Where-Object { $_.studentId -eq $user.id })
                if ($mine.Count -gt 200) { foreach ($old in $mine[0..($mine.Count - 201)]) { [void]$list.Remove($old) } }
                $db.studyStarts = @($list)
                Save-Database -Db $db
                Send-Json -Context $ctx -StatusCode 201 -Payload @{ ok = $true }
                continue
            }

            # ---------- Ogrenci: karne, yanlislar, tekrar, odak ----------
            if ($method -eq "GET" -and $path -eq "/api/student/report-card") {
                $user = Require-Role -Db $db -Context $ctx -Role "student"
                if (-not $user) { continue }
                Send-Json -Context $ctx -StatusCode 200 -Payload @{ ok = $true; exams = @($db.exams | Where-Object { $_.studentId -eq $user.id }) }
                continue
            }

            if ($method -eq "GET" -and $path -eq "/api/student/mistakes") {
                $user = Require-Role -Db $db -Context $ctx -Role "student"
                if (-not $user) { continue }
                Send-Json -Context $ctx -StatusCode 200 -Payload @{
                    ok = $true
                    mistakes = @($db.mistakes | Where-Object { $_.studentId -eq $user.id })
                    reviewLog = @($db.reviewLog | Where-Object { $_.studentId -eq $user.id })
                }
                continue
            }

            if ($method -eq "POST" -and $path -eq "/api/student/mistakes/attempt") {
                $user = Require-Role -Db $db -Context $ctx -Role "student"
                if (-not $user) { continue }
                $body = Read-JsonBody -Request $req
                $mis = @($db.mistakes) | Where-Object { $_.id -eq [string]$body.id -and $_.studentId -eq $user.id } | Select-Object -First 1
                if (-not $mis) { Send-Json -Context $ctx -StatusCode 404 -Payload @{ ok = $false; error = "Kayit bulunamadi." }; continue }
                $nowIso = (Get-Date).ToString("o")
                $mis.attempts = [int]$mis.attempts + 1
                if ([bool]$body.correct) {
                    $mis.status = "learned"
                    $mis.learnedAt = $nowIso
                }
                # Her tekrar denemesi kaydedilir (odul sistemi haftalik tekrar sayisini buradan hesaplar)
                $mode = if ([string]$body.mode -eq "review") { "review" } else { "practice" }
                $logList = [System.Collections.ArrayList]@($db.reviewLog | Where-Object { $_ })
                [void]$logList.Add([ordered]@{
                    id = "rv_" + [guid]::NewGuid().ToString("N").Substring(0, 8)
                    studentId = $user.id
                    mistakeId = $mis.id
                    mode = $mode
                    date = $nowIso
                    correct = [bool]$body.correct
                })
                $db.reviewLog = @($logList)
                Save-Database -Db $db
                Send-Json -Context $ctx -StatusCode 200 -Payload @{ ok = $true; mistake = $mis }
                continue
            }

            if ($method -eq "GET" -and $path -eq "/api/student/focus") {
                $user = Require-Role -Db $db -Context $ctx -Role "student"
                if (-not $user) { continue }
                $settings = @($db.focusSettings) | Where-Object { $_.studentId -eq $user.id } | Select-Object -First 1
                if (-not $settings) { $settings = @{ studentId = $user.id; focusMinutes = 25; breakMinutes = 5 } }
                $policy = @($db.appPolicies) | Where-Object { $_.studentId -eq $user.id } | Select-Object -First 1
                $allowed = if ($policy) { @($policy.allowedApps) } else { @("calculator", "notes", "dictionary") }
                Send-Json -Context $ctx -StatusCode 200 -Payload @{
                    ok = $true
                    settings = $settings
                    allowedApps = $allowed
                    sessions = @($db.focusSessions | Where-Object { $_.studentId -eq $user.id })
                }
                continue
            }

            if ($method -eq "PUT" -and $path -eq "/api/student/focus-settings") {
                $user = Require-Role -Db $db -Context $ctx -Role "student"
                if (-not $user) { continue }
                $body = Read-JsonBody -Request $req
                $fm = [int]$body.focusMinutes
                $bm = [int]$body.breakMinutes
                if ($fm -lt 5 -or $fm -gt 90 -or $bm -lt 1 -or $bm -gt 30) {
                    Send-Json -Context $ctx -StatusCode 400 -Payload @{ ok = $false; error = (T "Odak s\u00FCresi 5-90, mola 1-30 dakika olmal\u0131.") }
                    continue
                }
                $existing = @($db.focusSettings) | Where-Object { $_.studentId -eq $user.id } | Select-Object -First 1
                if ($existing) {
                    $existing.focusMinutes = $fm
                    $existing.breakMinutes = $bm
                } else {
                    $list = [System.Collections.ArrayList]@($db.focusSettings)
                    $existing = [pscustomobject]@{ studentId = $user.id; focusMinutes = $fm; breakMinutes = $bm }
                    [void]$list.Add($existing)
                    $db.focusSettings = @($list)
                }
                # Gunluk calisma hedefi (dakika), istege bagli
                if ($body.dailyGoalMinutes) {
                    $dg = [int]$body.dailyGoalMinutes
                    if ($dg -ge 10 -and $dg -le 480) { $existing | Add-Member -NotePropertyName dailyGoalMinutes -NotePropertyValue $dg -Force }
                }
                Save-Database -Db $db
                Send-Json -Context $ctx -StatusCode 200 -Payload @{ ok = $true }
                continue
            }

            if ($method -eq "POST" -and $path -eq "/api/student/focus-session") {
                $user = Require-Role -Db $db -Context $ctx -Role "student"
                if (-not $user) { continue }
                $body = Read-JsonBody -Request $req
                $minutes = [int]$body.minutes
                if ($minutes -lt 1 -or $minutes -gt 180) { Send-Json -Context $ctx -StatusCode 400 -Payload @{ ok = $false; error = "Gecersiz sure." }; continue }
                $list = [System.Collections.ArrayList]@($db.focusSessions)
                [void]$list.Add([ordered]@{
                    id = "fs_" + [guid]::NewGuid().ToString("N").Substring(0, 8)
                    studentId = $user.id
                    date = (Get-Date).ToString("o")
                    minutes = $minutes
                    completed = [bool]$body.completed
                    leftCount = [int]$body.leftCount
                    subject = [string]$body.subject
                })
                $db.focusSessions = @($list)
                Save-Database -Db $db
                Send-Json -Context $ctx -StatusCode 201 -Payload @{ ok = $true; summary = (Get-StudentBadgeSummary -Db $db -StudentId $user.id) }
                continue
            }

            # Rozetlerim + sinif siralamasi
            if ($method -eq "GET" -and $path -eq "/api/student/badges") {
                $user = Require-Role -Db $db -Context $ctx -Role "student"
                if (-not $user) { continue }
                $ids = Get-ClassmateIds -Db $db -StudentId $user.id
                if (-not ($ids -contains $user.id)) { $ids = @($ids) + $user.id }
                Send-Json -Context $ctx -StatusCode 200 -Payload @{
                    ok = $true
                    summary = (Get-StudentBadgeSummary -Db $db -StudentId $user.id)
                    leaderboard = @(Get-BadgeLeaderboard -Db $db -StudentIds $ids -MeId $user.id)
                }
                continue
            }

            # Odaktan 3. cikista ogretmene bildirim (oturum basina bir kez)
            if ($method -eq "POST" -and $path -eq "/api/student/focus-alert") {
                $user = Require-Role -Db $db -Context $ctx -Role "student"
                if (-not $user) { continue }
                $body = Read-JsonBody -Request $req
                $left = [int]$body.leftCount
                $key = ([string]$body.sessionKey) -replace '[^A-Za-z0-9_-]', ''
                if ($left -lt 3 -or -not $key) { Send-Json -Context $ctx -StatusCode 400 -Payload @{ ok = $false; error = "Gecersiz istek." }; continue }
                if ($key.Length -gt 40) { $key = $key.Substring(0, 40) }
                $tids = @($db.teacherStudents | Where-Object { $_.studentId -eq $user.id } | ForEach-Object { [string]$_.teacherId } | Select-Object -Unique)
                $subject = Limit-Text -Text ([string]$body.subject) -Max 40
                $sent = 0
                $list = [System.Collections.ArrayList]@($db.teacherAlerts | Where-Object { $_ })
                foreach ($tid in $tids) {
                    $aid = "fx_" + $user.id + "_" + $tid + "_" + $key
                    $existing = @($list | Where-Object { $_.id -eq $aid }) | Select-Object -First 1
                    if ($existing) { $existing.leftCount = $left; $existing.createdAt = (Get-LocalNow).ToString("o"); $sent++; continue }
                    [void]$list.Add([pscustomobject][ordered]@{
                        id = $aid
                        teacherId = $tid
                        studentId = $user.id
                        studentName = ([string]$user.firstName + " " + [string]$user.lastName)
                        subject = $subject
                        leftCount = $left
                        type = "focus_exit"
                        createdAt = (Get-LocalNow).ToString("o")
                        read = $false
                    })
                    $sent++
                }
                # Liste buyumesin: son 300 bildirim
                if ($list.Count -gt 300) { $list = [System.Collections.ArrayList]@($list[($list.Count - 300)..($list.Count - 1)]) }
                $db.teacherAlerts = @($list)
                Save-Database -Db $db
                Send-Json -Context $ctx -StatusCode 201 -Payload @{ ok = $true; notified = $sent }
                continue
            }

            # ---------- Veli: haftalik rapor ve izinli uygulamalar ----------
            if ($method -eq "GET" -and $path -eq "/api/parent/weekly-report") {
                $user = Require-Role -Db $db -Context $ctx -Role "parent"
                if (-not $user) { continue }
                $sid = [string]$req.QueryString["studentId"]
                if (-not (Test-ParentLink -Db $db -ParentId $user.id -StudentId $sid)) {
                    Send-Json -Context $ctx -StatusCode 403 -Payload @{ ok = $false; error = (T "Bu \u00F6\u011Frencinin bilgilerine eri\u015Fim yetkiniz yok.") }
                    continue
                }
                $st = @($db.users) | Where-Object { $_.id -eq $sid -and $_.role -eq "student" } | Select-Object -First 1
                $policy = @($db.appPolicies) | Where-Object { $_.studentId -eq $sid } | Select-Object -First 1
                $settings = @($db.focusSettings) | Where-Object { $_.studentId -eq $sid } | Select-Object -First 1
                Send-Json -Context $ctx -StatusCode 200 -Payload @{
                    ok = $true
                    parent = (Get-SanitizedUser -User $user)
                    student = (Get-SanitizedUser -User $st)
                    exams = @($db.exams | Where-Object { $_.studentId -eq $sid })
                    mistakes = @($db.mistakes | Where-Object { $_.studentId -eq $sid })
                    reviewLog = @($db.reviewLog | Where-Object { $_.studentId -eq $sid })
                    focusSessions = @($db.focusSessions | Where-Object { $_.studentId -eq $sid })
                    focusSettings = $settings
                    quizResults = @($db.quizResults | Where-Object { $_.studentId -eq $sid })
                    allowedApps = $(if ($policy) { @($policy.allowedApps) } else { @("calculator", "notes", "dictionary") })
                }
                continue
            }

            if ($method -eq "PUT" -and $path -eq "/api/parent/app-policy") {
                $user = Require-Role -Db $db -Context $ctx -Role "parent"
                if (-not $user) { continue }
                $body = Read-JsonBody -Request $req
                $sid = [string]$body.studentId
                if (-not (Test-ParentLink -Db $db -ParentId $user.id -StudentId $sid)) {
                    Send-Json -Context $ctx -StatusCode 403 -Payload @{ ok = $false; error = (T "Bu \u00F6\u011Frencinin bilgilerine eri\u015Fim yetkiniz yok.") }
                    continue
                }
                $apps = @(@($body.allowedApps) | ForEach-Object { [string]$_ } | Where-Object { $allowedAppKeys -contains $_ } | Select-Object -Unique)
                $policy = @($db.appPolicies) | Where-Object { $_.studentId -eq $sid } | Select-Object -First 1
                if ($policy) {
                    $policy.allowedApps = $apps
                } else {
                    $list = [System.Collections.ArrayList]@($db.appPolicies)
                    [void]$list.Add([ordered]@{ studentId = $sid; allowedApps = $apps })
                    $db.appPolicies = @($list)
                }
                Save-Database -Db $db
                Send-Json -Context $ctx -StatusCode 200 -Payload @{ ok = $true; allowedApps = $apps }
                continue
            }

            # ---------- Yapay zeka: Hatami acikla, Konuyu anlat, Asistan ----------
            # Modele yalnizca ders konusu, soru, secilen cevap, dogru cevap ve sinif duzeyi gider.
            # Ad, soyad, okul, ogrenci numarasi, e-posta gonderilmez. Puanlama her zaman bizim cevap anahtarimizla yapilir.
            if ($method -eq "POST" -and $path -eq "/api/ai/feedback") {
                $inputData = Read-JsonBody -Request $req
                $authU = Get-AuthUser -Db $db -Request $req
                $gradeForKey = if ($authU) { [string]$authU.gradeLevel } else { "" }
                $cacheKey = Get-AiCacheKey -Parts @($path, $gradeForKey, [string]$inputData.topic, [string]$inputData.question, [string]$inputData.selectedAnswer, [string]$inputData.correctAnswer)
                $user = Initialize-AiRequest -Db $db -Context $ctx -CacheKey $cacheKey
                if (-not $user) { continue }
                $topic = Limit-Text -Text ([string]$inputData.topic) -Max 80
                $question = Limit-Text -Text ([string]$inputData.question) -Max 400
                $selectedAnswer = Limit-Text -Text ([string]$inputData.selectedAnswer) -Max 120
                $correctAnswer = Limit-Text -Text ([string]$inputData.correctAnswer) -Max 120
                $grade = Limit-Text -Text ([string]$user.gradeLevel) -Max 20
                if (-not $question -or -not $selectedAnswer -or -not $correctAnswer) {
                    Send-Json -Context $ctx -StatusCode 400 -Payload @{ ok = $false; reason = "bad_request" }
                    continue
                }
                $systemPrompt = T "Sen ortaokul \u00F6\u011Fretmenisin ve \u00F6\u011Frencinle do\u011Frudan konu\u015Fuyorsun; ikinci tekil ki\u015Fiyle hitap et. Sana verilen do\u011Fru cevap kesindir: onu de\u011Fi\u015Ftirme, puan verme. Se\u00E7ilen yanl\u0131\u015F cevaba nas\u0131l ula\u015F\u0131lm\u0131\u015F olabilece\u011Fini tahmin edip hatay\u0131 bir c\u00FCmlede s\u00F6yle, sonra do\u011Fru \u00E7\u00F6z\u00FCm\u00FCn ilk ad\u0131m\u0131n\u0131 g\u00F6ster. En fazla 3 k\u0131sa c\u00FCmle, sade T\u00FCrk\u00E7e, Markdown kullanma."
                $userPrompt = (T "Ders konusu: ") + $topic + "`n" + (T "S\u0131n\u0131f: ") + $grade + "`n" + (T "Soru: ") + $question + "`n" + (T "Se\u00E7ti\u011Fim cevap: ") + $selectedAnswer + "`n" + (T "Do\u011Fru cevap: ") + $correctAnswer + "`n" + (T "Hatam\u0131 a\u00E7\u0131kla.")
                Start-AiRequest -Context $ctx -Kind "feedback" -Temperature 0.2 -CacheKey $cacheKey -Messages @(
                    @{ role = "system"; content = $systemPrompt },
                    @{ role = "user"; content = $userPrompt }
                )
                continue
            }

            if ($method -eq "POST" -and $path -eq "/api/ai/topic") {
                $inputData = Read-JsonBody -Request $req
                $authU = Get-AuthUser -Db $db -Request $req
                $gradeForKey = if ($authU) { [string]$authU.gradeLevel } else { "" }
                $cacheKey = Get-AiCacheKey -Parts @($path, $gradeForKey, [string]$inputData.topic, [string]$inputData.question, [string]$inputData.selectedAnswer, [string]$inputData.correctAnswer)
                $user = Initialize-AiRequest -Db $db -Context $ctx -CacheKey $cacheKey
                if (-not $user) { continue }
                $topic = Limit-Text -Text ([string]$inputData.topic) -Max 80
                $question = Limit-Text -Text ([string]$inputData.question) -Max 400
                $grade = Limit-Text -Text ([string]$user.gradeLevel) -Max 20
                if (-not $topic) {
                    Send-Json -Context $ctx -StatusCode 400 -Payload @{ ok = $false; reason = "bad_request" }
                    continue
                }
                $systemPrompt = T "Sen ortaokul \u00F6\u011Fretmenisin ve \u00F6\u011Frencinle do\u011Frudan konu\u015Fuyorsun; ikinci tekil ki\u015Fiyle hitap et. \u0130stenen konuyu s\u0131n\u0131f d\u00FCzeyine uygun anlat: \u00F6nce bir c\u00FCmlelik tan\u0131m, sonra ad\u0131m ad\u0131m tek bir basit \u00F6rnek, en sonda bir ipucu. En fazla 6 k\u0131sa c\u00FCmle, sade T\u00FCrk\u00E7e, Markdown kullanma."
                $userPrompt = (T "Ders konusu: ") + $topic + "`n" + (T "S\u0131n\u0131f: ") + $grade + "`n"
                if ($question) { $userPrompt += (T "\u00D6rnek soru: ") + $question + "`n" }
                $userPrompt += (T "Bu konuyu bana anlat.")
                Start-AiRequest -Context $ctx -Kind "topic" -Temperature 0.3 -CacheKey $cacheKey -Messages @(
                    @{ role = "system"; content = $systemPrompt },
                    @{ role = "user"; content = $userPrompt }
                )
                continue
            }

            # Konu sunumu: ogrencinin eksik oldugunu soyledigi konu icin slaytlar (JSON)
            # Modele yalnizca ders, konu, sinif duzeyi ve ogrencinin kisa notu gider.
            if ($method -eq "POST" -and $path -eq "/api/ai/presentation") {
                $inputData = Read-JsonBody -Request $req
                $authU = Get-AuthUser -Db $db -Request $req
                $gradeForKey = if ($authU) { [string]$authU.gradeLevel } else { "" }
                $cacheKey = Get-AiCacheKey -Parts @($path, $gradeForKey, [string]$inputData.subject, [string]$inputData.topic, [string]$inputData.note)
                $user = Initialize-AiRequest -Db $db -Context $ctx -CacheKey $cacheKey
                if (-not $user) { continue }
                $subject = Limit-Text -Text ([string]$inputData.subject) -Max 60
                $topic = Limit-Text -Text ([string]$inputData.topic) -Max 100
                $note = Limit-Text -Text ([string]$inputData.note) -Max 300
                $grade = Limit-Text -Text ([string]$user.gradeLevel) -Max 20
                if (-not $topic) { Send-Json -Context $ctx -StatusCode 400 -Payload @{ ok = $false; reason = "bad_request" }; continue }
                $sys = T "Sen ortaokul ve lise \u00F6\u011Frencilerine ders anlatan bir \u00F6\u011Fretmensin. \u00D6\u011Frencinin eksik oldu\u011Fu konu i\u00E7in k\u0131sa bir ders sunumu haz\u0131rla. Yaln\u0131zca ge\u00E7erli JSON d\u00F6nd\u00FCr, ba\u015Fka hi\u00E7bir \u015Fey yazma. En d\u0131\u015Ftaki de\u011Fer bir dizi de\u011Fil, tek bir nesne olmal\u0131. Mutlaka 6 ya da 7 slayt yaz: intro, concept, concept, example, mistake, practice, summary. \u015Eema: {""title"": metin, ""slides"": [ {""type"": ""intro|concept|example|mistake|practice|summary"", ""title"": metin, ""bullets"": [metin], ""example"": metin (iste\u011Fe ba\u011Fl\u0131), ""question"": {""text"": metin, ""options"": [3 ya da 4 metin], ""answer"": options i\u00E7indeki do\u011Fru se\u00E7enek ile ayn\u0131 metin, ""explain"": metin} (yaln\u0131zca practice slayt\u0131nda)} ]}. Kurallar: 6 ya da 7 slayt; s\u0131ra: intro, 1-2 concept, example, mistake, practice, summary. Her slaytta en fazla 4 madde, her madde en fazla 14 kelime. example slayt\u0131nda ad\u0131m ad\u0131m \u00E7\u00F6z\u00FCm ver. mistake slayt\u0131nda bu konuda en s\u0131k yap\u0131lan hatay\u0131 ve do\u011Frusunu yaz. T\u00FCrk\u00E7e, s\u0131n\u0131f d\u00FCzeyine uygun, \u00F6\u011Frenciye 'sen' diye hitap et. Bilgiler do\u011Fru olsun; emin olmad\u0131\u011F\u0131n bilgiyi yazma. Markdown kullanma."
                $usr = (T "Ders: ") + $subject + "`n" + (T "Konu: ") + $topic + "`n" + (T "S\u0131n\u0131f: ") + $grade + "`n"
                if ($note) { $usr += (T "\u00D6\u011Frencinin notu (neyi anlamad\u0131\u011F\u0131): ") + $note + "`n" }
                $usr += (T "Bu konu i\u00E7in sunumu haz\u0131rla.")
                Start-AiRequest -Context $ctx -Kind "presentation" -Temperature 0.3 -CacheKey $cacheKey -MaxTokens 2000 -JsonMode -Messages @(
                    @{ role = "system"; content = $sys },
                    @{ role = "user"; content = $usr }
                )
                continue
            }

            # Kaydedilen sunumlar (ogrencinin kendi hesabinda)
            if ($method -eq "GET" -and $path -eq "/api/student/presentations") {
                $user = Require-Role -Db $db -Context $ctx -Role "student"
                if (-not $user) { continue }
                Send-Json -Context $ctx -StatusCode 200 -Payload @{ ok = $true; presentations = @($db.presentations | Where-Object { $_.studentId -eq $user.id }) }
                continue
            }

            if ($method -eq "POST" -and $path -eq "/api/student/presentations") {
                $user = Require-Role -Db $db -Context $ctx -Role "student"
                if (-not $user) { continue }
                $body = Read-JsonBody -Request $req
                $deckJson = ($body.deck | ConvertTo-Json -Depth 8 -Compress)
                if (-not $body.deck -or $deckJson.Length -gt 40000 -or @($body.deck.slides).Count -lt 1) { Send-Json -Context $ctx -StatusCode 400 -Payload @{ ok = $false; error = "Gecersiz sunum." }; continue }
                $mine = @($db.presentations | Where-Object { $_ -and $_.studentId -eq $user.id })
                $others = @($db.presentations | Where-Object { $_ -and $_.studentId -ne $user.id })
                # Ogrenci basina en fazla 15 sunum: en eski silinir
                if ($mine.Count -ge 15) { $mine = @($mine | Select-Object -Last 14) }
                $rec = [ordered]@{
                    id = "pr_" + [guid]::NewGuid().ToString("N").Substring(0, 10)
                    studentId = $user.id
                    subject = (Limit-Text -Text ([string]$body.subject) -Max 60)
                    topic = (Limit-Text -Text ([string]$body.topic) -Max 100)
                    source = $(if ([string]$body.source -eq "fallback") { "fallback" } else { "ai" })
                    deck = $body.deck
                    createdAt = (Get-Date).ToString("o")
                }
                $db.presentations = @($others + $mine + $rec)
                Save-Database -Db $db
                Send-Json -Context $ctx -StatusCode 201 -Payload @{ ok = $true; id = $rec.id }
                continue
            }

            if ($method -eq "POST" -and $path -eq "/api/student/presentations/delete") {
                $user = Require-Role -Db $db -Context $ctx -Role "student"
                if (-not $user) { continue }
                $body = Read-JsonBody -Request $req
                $db.presentations = @($db.presentations | Where-Object { $_ -and -not ($_.id -eq [string]$body.id -and $_.studentId -eq $user.id) })
                Save-Database -Db $db
                Send-Json -Context $ctx -StatusCode 200 -Payload @{ ok = $true }
                continue
            }

            if ($method -eq "POST" -and $path -eq "/api/ai/chat") {
                $user = Initialize-AiRequest -Db $db -Context $ctx
                if (-not $user) { continue }
                $body = Read-JsonBody -Request $req
                $history = @($body.messages | Where-Object { $_ -and ($_.role -eq "user" -or $_.role -eq "assistant") -and -not [string]::IsNullOrWhiteSpace([string]$_.content) })
                if ($history.Count -eq 0) { Send-Json -Context $ctx -StatusCode 400 -Payload @{ ok = $false; reason = "bad_request" }; continue }
                if ($history.Count -gt 8) { $history = $history[($history.Count - 8)..($history.Count - 1)] }
                $chatSystem = T "Sen ortaokul \u00F6\u011Frencilerine yard\u0131m eden sab\u0131rl\u0131 bir \u00F6\u011Fretmen asistan\u0131s\u0131n. T\u00FCrk\u00E7e, k\u0131sa ve sade cevap ver (en fazla 5 c\u00FCmle), Markdown kullanma. \u00D6devin cevab\u0131n\u0131 hemen verme; \u00F6nce ipucu ver ve d\u00FC\u015F\u00FCnmeye y\u00F6nlendir. Samimi konu\u015F ve ikinci tekil ki\u015Fiyle hitap et. Ders d\u0131\u015F\u0131 veya uygunsuz konularda nazik\u00E7e derse d\u00F6n. Ki\u015Fisel bilgi (ad, okul, adres, telefon) isteme."
                $msgs = @(@{ role = "system"; content = $chatSystem })
                foreach ($h in $history) {
                    $msgs += @{ role = [string]$h.role; content = (Limit-Text -Text ([string]$h.content) -Max 600) }
                }
                Start-AiRequest -Context $ctx -Kind "chat" -Messages $msgs
                continue
            }

            if ($method -eq "GET" -and $path -eq "/api/health") {
                Send-Json -Context $ctx -StatusCode 200 -Payload @{ ok = $true }
                continue
            }

            $res.StatusCode = 404
            $res.Close()
        } catch {
            try {
                Send-Json -Context $ctx -StatusCode 500 -Payload @{ ok = $false; error = $_.Exception.Message }
            } catch {
                try { $res.Close() } catch {}
            }
        }
    }
} finally {
    $listener.Stop()
    $listener.Close()
}
