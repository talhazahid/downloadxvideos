param(
  [string]$BaseUrl = "https://savevideoz.com",
  [switch]$Download
)

$ErrorActionPreference = "Stop"
$ProgressPreference = "SilentlyContinue"

function Post-Json([string]$url, [hashtable]$body) {
  return Invoke-RestMethod -Method Post -Uri $url -ContentType "application/json" -Body ($body | ConvertTo-Json -Depth 12)
}

function Select-FormatId($formats) {
  if (-not $formats) { return $null }
  foreach ($f in $formats) {
    $q = [string]$f.quality
    if ($q -match "(?i)audio") { continue }
    if ($f.format_id) { return [string]$f.format_id }
  }
  if ($formats[0].format_id) { return [string]$formats[0].format_id }
  return $null
}

$BaseUrl = $BaseUrl.TrimEnd("/")

$cases = @(
  @{ name = "Twitter/X";   url = "https://x.com/Kanatunga/status/2004092859184820309?s=20" },
  @{ name = "TikTok";      url = "https://www.tiktok.com/@filza_writes46/video/7581502549044268296?is_from_webapp=1&sender_device=pc" },
  @{ name = "Instagram";   url = "https://www.instagram.com/p/aye83DjauH/" },
  @{ name = "Facebook";    url = "https://www.facebook.com/cnn/videos/10155529876156509/" },
  @{ name = "LinkedIn";    url = "https://www.linkedin.com/posts/mishalkhawaja_sendinblueviews-toronto-digitalmarketing-ugcPost-6850898786781339649-mM20" },
  @{ name = "Twitch";      url = "https://www.twitch.tv/vanillatv/clips?filter=clips&range=all" },
  @{ name = "Bilibili";    url = "http://www.bilibili.com/video/av1074402/" },
  @{ name = "Dailymotion"; url = "http://www.dailymotion.com/video/x5kesuj_office-christmas-party-review-jason-bateman-olivia-munn-t-j-miller_news" }
)

Write-Host "Base: $BaseUrl"
Write-Host "Mode: " -NoNewline
Write-Host ($(if ($Download) { "info+download" } else { "info-only" }))
Write-Host ""

foreach ($c in $cases) {
  $name = $c.name
  $url = $c.url
  Write-Host "[$name] info..." -NoNewline

  try {
    $info = Post-Json "$BaseUrl/api/video/info" @{ url = $url }
    if ($info.success -eq $false -or $info.error) {
      Write-Host " FAIL"
      Write-Host "  error: $($info.error)"
      continue
    }

    $formatId = Select-FormatId $info.formats
    Write-Host " OK (format_id=$formatId)"

    if (-not $Download) { continue }
    if (-not $formatId) {
      Write-Host "  download: SKIP (no format_id)"
      continue
    }

    Write-Host "  download..." -NoNewline
    $dl = Post-Json "$BaseUrl/api/video/download" @{ url = $url; format_id = $formatId }
    if ($dl.success -ne $true -or -not $dl.downloadId) {
      Write-Host " FAIL"
      Write-Host "   error: $($dl.error)"
      continue
    }
    Write-Host " OK (id=$($dl.downloadId), size_bytes=$($dl.size_bytes))"
  } catch {
    Write-Host " FAIL"
    Write-Host "  exception: $($_.Exception.Message)"
  }
}

