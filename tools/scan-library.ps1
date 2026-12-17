$ErrorActionPreference = "Stop"
$baseDir = Split-Path -Parent (Split-Path -Parent $MyInvocation.MyCommand.Path)
$dataDir = Join-Path $baseDir "data"
$libPath = Join-Path $dataDir "library.json"
$utf8NoBom = New-Object System.Text.UTF8Encoding($false)

function Get-NaturalKey([string]$name) {
  return [regex]::Replace($name, '\d+', { param($m) $m.Value.PadLeft(10, '0') })
}

function Get-Slug([string]$text) {
  $norm = $text.Normalize([System.Text.NormalizationForm]::FormD)
  $sb = New-Object System.Text.StringBuilder
  foreach ($ch in $norm.ToCharArray()) {
    $cat = [System.Globalization.CharUnicodeInfo]::GetUnicodeCategory($ch)
    if ($cat -ne [System.Globalization.UnicodeCategory]::NonSpacingMark) {
      [void]$sb.Append($ch)
    }
  }
  $clean = $sb.ToString().ToLowerInvariant() -replace 'đ', 'd'
  $clean = $clean -replace '[^a-z0-9]+', '-'
  return $clean.Trim('-')
}

function Get-MdTitle([string]$filePath, [string]$fileName) {
  $raw = [System.IO.File]::ReadAllText($filePath, $utf8NoBom).TrimStart([char]0xFEFF)
  foreach ($line in ($raw -split "\r?\n")) {
    $t = $line.Trim()
    if (-not $t) { continue }
    if ($t -match '^#{1,3}\s+(.+?)\s*#*$') {
      return $Matches[1].Trim()
    }
    break
  }
  return ([System.IO.Path]::GetFileNameWithoutExtension($fileName) -replace '[_-]+', ' ').Trim()
}

function Format-VolumeName([string]$folderName) {
  $clean = ($folderName -replace '[_-]+', ' ').Trim()
  $clean = $clean -replace '^Tap\s*0*(\d+)', 'Tập $1:'
  return $clean
}

$palette = @("#7C2D12", "#1E3A8A", "#065F46", "#581C87", "#991B1B", "#374151")
$storyDirs = Get-ChildItem -Directory $dataDir | Sort-Object { Get-NaturalKey $_.Name }

$storiesSummary = New-Object System.Collections.Generic.List[object]
$colorIdx = 0

foreach ($sDir in $storyDirs) {
  $storyName = $sDir.Name
  $storyId = Get-Slug $storyName
  $metaPath = Join-Path $sDir.FullName "meta.json"

  # Giữ lại thông tin tác giả/giới thiệu/màu bìa nếu đã có meta.json
  $existingMeta = $null
  if (Test-Path $metaPath) {
    try {
      $existingMeta = [System.IO.File]::ReadAllText($metaPath, $utf8NoBom) | ConvertFrom-Json
    } catch { $existingMeta = $null }
  }

  $subDirs = Get-ChildItem -Directory $sDir.FullName | Sort-Object { Get-NaturalKey $_.Name }
  $rootMds = Get-ChildItem -File $sDir.FullName -Filter "*.md" | Sort-Object { Get-NaturalKey $_.Name }

  $volumes = New-Object System.Collections.Generic.List[object]
  $chapId = 0
  $volId = 0

  if ($subDirs.Count -gt 0) {
    foreach ($vDir in $subDirs) {
      $mdFiles = Get-ChildItem -File $vDir.FullName -Filter "*.md" | Sort-Object { Get-NaturalKey $_.Name }
      if ($mdFiles.Count -eq 0) { continue }
      $volId++
      $volChapters = New-Object System.Collections.Generic.List[object]
      foreach ($f in $mdFiles) {
        $chapId++
        $volChapters.Add([ordered]@{
          id = $chapId
          title = (Get-MdTitle $f.FullName $f.Name)
          file = "./data/$storyName/$($vDir.Name)/$($f.Name)"
        })
      }
      $volumes.Add([ordered]@{
        id = $volId
        title = (Format-VolumeName $vDir.Name)
        chapters = $volChapters
      })
    }
  }

  if ($rootMds.Count -gt 0) {
    $volId++
    $volChapters = New-Object System.Collections.Generic.List[object]
    foreach ($f in $rootMds) {
      $chapId++
      $volChapters.Add([ordered]@{
        id = $chapId
        title = (Get-MdTitle $f.FullName $f.Name)
        file = "./data/$storyName/$($f.Name)"
      })
    }
    $volumes.Add([ordered]@{
      id = $volId
      title = if ($subDirs.Count -gt 0) { "Tập khác" } else { "Danh sách tập" }
      chapters = $volChapters
    })
  }

  if ($chapId -eq 0) { continue }

  $coverColor = if ($existingMeta -and $existingMeta.coverColor) { $existingMeta.coverColor } else { $palette[$colorIdx % $palette.Count] }
  $colorIdx++

  $author = if ($existingMeta -and $existingMeta.author) { $existingMeta.author } else { "Sưu tầm" }
  $genres = if ($existingMeta -and $existingMeta.genres) { $existingMeta.genres } else { @("Truyện chữ") }
  $desc = if ($existingMeta -and $existingMeta.description) { $existingMeta.description } else { "Bộ truyện $storyName gồm $chapId chương định dạng Markdown, hỗ trợ đọc offline 100%." }

  $metaPayload = [ordered]@{
    id = $storyId
    title = if ($existingMeta -and $existingMeta.title) { $existingMeta.title } else { $storyName }
    author = $author
    genres = $genres
    description = $desc
    coverColor = $coverColor
    totalChapters = $chapId
    volumes = $volumes
  }
  [System.IO.File]::WriteAllText($metaPath, ($metaPayload | ConvertTo-Json -Depth 6), $utf8NoBom)

  $storiesSummary.Add([ordered]@{
    id = $storyId
    title = $metaPayload.title
    author = $author
    genres = $genres
    description = $desc
    coverColor = $coverColor
    totalChapters = $chapId
    totalVolumes = $volumes.Count
    metaFile = "./data/$storyName/meta.json"
  })
}

$libPayload = [ordered]@{
  libraryTitle = "Tủ Truyện Offline"
  updatedAt = (Get-Date -Format "yyyy-MM-dd")
  stories = $storiesSummary
}
[System.IO.File]::WriteAllText($libPath, ($libPayload | ConvertTo-Json -Depth 6), $utf8NoBom)

Write-Host "Da cap nhat Tu Truyen: $($storiesSummary.Count) bo truyen"
foreach ($s in $storiesSummary) {
  Write-Host " - $($s.title): $($s.totalVolumes) tap, $($s.totalChapters) chuong"
}
